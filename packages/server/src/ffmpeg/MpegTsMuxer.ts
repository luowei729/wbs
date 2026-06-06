/**
 * MPEG-TS 复用器
 * 将前端 WebCodecs 输出的原始 H.264 (Annex B) 和 AAC (裸帧) 数据
 * 封装为标准的 MPEG-TS 流（188 字节包），供 FFmpeg 的 -f mpegts 解复用
 *
 * 工作原理：
 * 1. PAT (Program Association Table) → PID 0x0000：声明节目存在
 * 2. PMT (Program Map Table) → PID 0x1000：声明视频(PID 0x0100)和音频(PID 0x0101)流
 * 3. 视频 PES → TS packets：H.264 Annex B 数据封装为 PES，带 PCR 时钟参考
 * 4. 音频 PES → TS packets：AAC 裸帧添加 ADTS 头后封装为 PES
 *
 * 关键格式转换：
 * - H.264: WebCodecs 输出 Annex B 格式（带 00 00 01 起始码），可直接使用
 * - AAC: WebCodecs 输出裸 AAC 帧，需要添加 7 字节 ADTS 头
 */

import { spawn, ChildProcess } from 'child_process';
import { mkdtempSync, writeFileSync, unlinkSync, readdirSync, statSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

// ==================== MPEG-TS 常量 ====================

/** TS 包固定大小（字节） */
const TS_PACKET_SIZE = 188;
/** TS 同步字节 */
const SYNC_BYTE = 0x47;

/** PID 分配 */
const PAT_PID = 0x0000;
const PMT_PID = 0x1000;
const VIDEO_PID = 0x0100;
const AUDIO_PID = 0x0101;

/** 流类型标识 */
const STREAM_TYPE_H264 = 0x1b;
const STREAM_TYPE_AAC = 0x0f;

/** PES 流 ID */
const PES_VIDEO_STREAM_ID = 0xe0;
const PES_AUDIO_STREAM_ID = 0xc0;

/** 90kHz 时钟频率（PTS/PCR 基准） */
const CLOCK_90KHZ = 90000;

// ==================== MpegTsMuxer 类 ====================

export class MpegTsMuxer {
  private patCounter = 0;   // PAT 包连续性计数器 (0-15)
  private pmtCounter = 0;   // PMT 包连续性计数器
  private videoCounter = 0; // 视频 TS 包连续性计数器
  private audioCounter = 0; // 音频 TS 包连续性计数器

  // 编码参数（用于 ADTS 头构造）
  private sampleRate: number;
  private channels: number;

  constructor(sampleRate: number = 48000, channels: number = 2) {
    this.sampleRate = sampleRate;
    this.channels = channels;
  }

  /**
   * 将视频/音频编码数据封装为 MPEG-TS 包序列
   * @param videoData H.264 Annex B 格式数据（可为 null）
   * @param audioData AAC 裸帧数据（可为 null）
   * @param videoTimestampUs 视频时间戳（微秒）
   * @param audioTimestampUs 音频时间戳（微秒）
   * @returns 完整的 MPEG-TS 包缓冲区，可直接写入 FFmpeg stdin
   */
  mux(
    videoData: Buffer | null,
    audioData: Buffer | null,
    videoTimestampUs: number,
    audioTimestampUs: number,
  ): Buffer {
    const packets: Buffer[] = [];

    // 每个 GOP 开头都需要 PAT + PMT，确保 FFmpeg 能正确识别流
    packets.push(this.buildPAT());
    packets.push(this.buildPMT());

    // 视频 PES：带 PCR 时钟参考（PCR 是解码器的时间基准）
    if (videoData && videoData.length > 0) {
      const pts = Math.floor(videoTimestampUs * CLOCK_90KHZ / 1_000_000);
      const pcr = pts; // 简化：PCR = PTS（无 B 帧时 DTS = PTS）
      const pes = this.buildPES(PES_VIDEO_STREAM_ID, videoData, pts, pts);
      const tsPackets = this.writePackets(
        VIDEO_PID, pes, pcr, true, this.videoCounter,
      );
      // 更新连续性计数器（每个 TS 包递增，0-15 循环）
      this.videoCounter = (this.videoCounter + tsPackets.length) & 0x0f;
      packets.push(...tsPackets);
    }

    // 音频 PES：不需要 PCR（音频时间由 PTS 确定）
    if (audioData && audioData.length > 0) {
      // AAC 裸帧需要添加 ADTS 头才能被 FFmpeg AAC 解码器识别
      const adtsFrame = this.wrapADTS(audioData);
      const pts = Math.floor(audioTimestampUs * CLOCK_90KHZ / 1_000_000);
      const pes = this.buildPES(PES_AUDIO_STREAM_ID, adtsFrame, pts, pts);
      const tsPackets = this.writePackets(
        AUDIO_PID, pes, -1, false, this.audioCounter,
      );
      this.audioCounter = (this.audioCounter + tsPackets.length) & 0x0f;
      packets.push(...tsPackets);
    }

    return Buffer.concat(packets);
  }

  // ==================== PAT/PMT 构造 ====================

  /**
   * 构造 PAT 包（Program Association Table）
   * PAT 声明节目中包含的 PMT 的 PID
   * 格式：table_id=0, program_number=1, PMT_PID=0x1000
   */
  private buildPAT(): Buffer {
    // PAT 负载：program_number(2) + reserved+PMT_PID(2) = 4 字节
    const payload = Buffer.alloc(4);
    payload.writeUInt16BE(0x0001, 0); // program_number = 1
    // reserved(3 bits=111) + PMT_PID(13 bits)
    payload.writeUInt16BE(0xe000 | PMT_PID, 2);

    // 完整 TS 包：sync(1) + header(3) + pointer_field(1) + table_header(8) + payload(4) + CRC(4)
    const packet = Buffer.alloc(TS_PACKET_SIZE, 0xff); // 填充 0xff
    let offset = 0;

    // TS 包头（4 字节）
    packet[offset++] = SYNC_BYTE;
    // transport_error(0) + payload_unit_start(1) + priority(0) + PID(13 bits=0)
    packet[offset++] = 0x40; // payload_unit_start_indicator = 1
    packet[offset++] = 0x00; // PID = 0 (PAT)
    // scrambling(00) + adaptation(01=payload only) + counter(4 bits)
    packet[offset++] = 0x10 | (this.patCounter & 0x0f);
    this.patCounter = (this.patCounter + 1) & 0x0f;

    // pointer_field（PAT 起始指示）
    packet[offset++] = 0x00;

    // PAT 表头（8 字节）
    packet[offset++] = 0x00; // table_id = 0 (PAT)
    // section_syntax_indicator(1) + 0(1) + reserved(2=11) + section_length(12)
    // section_length = payload(4) + CRC(4) = 8... 不对，包含 table_id 之后的一切
    // section_length = 5 (table header remainder) + 4 (program entry) + 4 (CRC) = 13
    const sectionLength = 5 + 4 + 4; // = 13
    packet.writeUInt16BE(0xb000 | sectionLength, offset);
    offset += 2;
    packet.writeUInt16BE(0x0001, offset); // transport_stream_id = 1
    offset += 2;
    // reserved(2=11) + version(5=0) + current_next(1=1)
    packet[offset++] = 0xc1;
    packet[offset++] = 0x00; // section_number = 0
    packet[offset++] = 0x00; // last_section_number = 0

    // program entry（4 字节）
    payload.copy(packet, offset);
    offset += 4;

    // CRC32（PAT 表的校验码）
    const crc = crc32Mpeg2(packet, 5, offset);
    packet.writeUInt32BE(crc, offset);

    return packet;
  }

  /**
   * 构造 PMT 包（Program Map Table）
   * PMT 声明节目中的基本流：视频(PID 0x0100) + 音频(PID 0x0101)
   */
  private buildPMT(): Buffer {
    const packet = Buffer.alloc(TS_PACKET_SIZE, 0xff);
    let offset = 0;

    // TS 包头
    packet[offset++] = SYNC_BYTE;
    packet[offset++] = 0x40 | ((PMT_PID >> 8) & 0x1f); // payload_unit_start + PID 高位
    packet[offset++] = PMT_PID & 0xff;                   // PID 低位
    packet[offset++] = 0x10 | (this.pmtCounter & 0x0f);
    this.pmtCounter = (this.pmtCounter + 1) & 0x0f;

    // pointer_field
    packet[offset++] = 0x00;

    // PMT 表头
    packet[offset++] = 0x02; // table_id = 2 (PMT)
    // 计算 section_length：table_header_rest(5) + PCR_PID(2) + program_info_length(2) + ES entries(10) + CRC(4) = 23
    const esEntries = 10; // 2 streams × 5 bytes each
    const sectionLength = 5 + 2 + 2 + esEntries + 4; // = 23
    packet.writeUInt16BE(0xb000 | sectionLength, offset);
    offset += 2;
    packet.writeUInt16BE(0x0001, offset); // program_number = 1
    offset += 2;
    packet[offset++] = 0xc1; // reserved + version(0) + current_next(1)
    packet[offset++] = 0x00; // section_number
    packet[offset++] = 0x00; // last_section_number

    // PCR PID（视频 PID，PCR 时钟参考在视频流中）
    packet.writeUInt16BE(0xe000 | VIDEO_PID, offset);
    offset += 2;

    // program_info_length = 0（无节目描述符）
    packet.writeUInt16BE(0xf000, offset);
    offset += 2;

    // ES entry 1：视频流
    packet[offset++] = STREAM_TYPE_H264;       // stream_type
    packet.writeUInt16BE(0xe000 | VIDEO_PID, offset); // reserved + elementary_PID
    offset += 2;
    // ES_info_length = 0
    packet.writeUInt16BE(0xf000, offset);
    offset += 2;

    // ES entry 2：音频流
    packet[offset++] = STREAM_TYPE_AAC;
    packet.writeUInt16BE(0xe000 | AUDIO_PID, offset);
    offset += 2;
    packet.writeUInt16BE(0xf000, offset);
    offset += 2;

    // CRC32
    const crc = crc32Mpeg2(packet, 5, offset);
    packet.writeUInt32BE(crc, offset);

    return packet;
  }

  // ==================== PES 构造 ====================

  /**
   * 构造 PES 包（Packetized Elementary Stream）
   * PES 将编码数据封装为带有时间戳的流式包
   * @param streamId PES 流 ID（0xe0=视频, 0xc0=音频）
   * @param data 编码数据
   * @param pts 显示时间戳（90kHz 时钟）
   * @param dts 解码时间戳（90kHz 时钟，无 B 帧时等于 PTS）
   */
  private buildPES(streamId: number, data: Buffer, pts: number, dts: number): Buffer {
    // PTS/DTS 编码（各 5 字节）
    const ptsBytes = this.encodeTimestamp(pts, 0b0010); // PTS marker: '0010'
    const dtsBytes = this.encodeTimestamp(dts, 0b0001); // DTS marker: '0001'

    // PES 可选头：PTS(5) + DTS(5) = 10 字节
    const headerDataLength = 10;

    // PES packet length = 可选头(3) + header_data_length字段本身(1 实际在可选头内) + data
    // 实际：PES_header_data_length(1) + PTS(5) + DTS(5) + data
    const pesPayloadLength = 3 + headerDataLength + data.length;

    // PES 头（9 字节固定 + 可选头 + data）
    const pes = Buffer.alloc(9 + headerDataLength + data.length);
    let offset = 0;

    // packet_start_code_prefix (3 bytes: 00 00 01)
    pes[offset++] = 0x00;
    pes[offset++] = 0x00;
    pes[offset++] = 0x01;

    // stream_id (1 byte)
    pes[offset++] = streamId;

    // PES_packet_length (2 bytes) — 超过 65535 时为 0（视频流允许）
    if (pesPayloadLength <= 65535) {
      pes.writeUInt16BE(pesPayloadLength, offset);
    } else {
      pes.writeUInt16BE(0, offset); // 0 表示长度不确定（视频流）
    }
    offset += 2;

    // PES 可选头（3 字节）
    // reserved(2=10) + scrambling(00) + priority(0) + alignment(0) + copyright(0) + original(0)
    pes[offset++] = 0x80;
    // PTS_DTS_flags(11=both) + ESCR(0) + ES_rate(0) + DSM(0) + additional(0) + CRC(0) + extension(0)
    pes[offset++] = 0xc0; // PTS + DTS
    // PES_header_data_length
    pes[offset++] = headerDataLength;

    // PTS（5 字节）
    ptsBytes.copy(pes, offset);
    offset += 5;
    // DTS（5 字节）
    dtsBytes.copy(pes, offset);
    offset += 5;

    // 编码数据
    data.copy(pes, offset);

    return pes;
  }

  /**
   * 编码 PTS/DTS 时间戳为 5 字节格式
   * 格式：marker(4 bits) + TS[32..30](3 bits) + marker(1) + TS[29..15](15 bits) + marker(1) + TS[14..0](15 bits) + marker(1)
   * @param ts 90kHz 时钟时间戳
   * @param marker 高 4 位标识（PTS: 0011/0010, DTS: 0001）
   */
  private encodeTimestamp(ts: number, marker: number): Buffer {
    const buf = Buffer.alloc(5);
    // 确保 ts 在 33 位范围内
    const tsLow = ts & 0xffffffff;
    const tsHigh = Math.floor(ts / 0x100000000) & 0x1;

    // Byte 0: marker(4) + TS[32..30](3) + marker(1)
    buf[0] = ((marker & 0x0f) << 4) | ((tsHigh & 0x01) << 3) | (((ts >> 29) & 0x07) << 0) | 0x01;
    // 更精确的实现：
    // bits: '0011' or '0010' or '0001' (marker) + TS32-TS30 + '1'
    const m = marker & 0x0f;
    const ts32_30 = (ts / 0x20000000) & 0x07; // 使用除法避免 JS 位运算 32 位限制
    buf[0] = (m << 4) | (ts32_30 << 1) | 0x01;

    // Byte 1-2: TS[29..15] + marker
    const ts29_15 = Math.floor(ts / 0x8000) & 0x7fff;
    buf[1] = (ts29_15 >> 8) & 0xff;
    buf[2] = ((ts29_15 & 0xff) << 0) | 0x01;
    // 修正：byte 2 的最低位是 marker '1'
    buf[2] = ((ts29_15 & 0x7f) << 1) | 0x01;
    buf[1] = (ts29_15 >> 7) & 0xff;

    // Byte 3-4: TS[14..0] + marker
    const ts14_0 = ts & 0x7fff;
    buf[3] = (ts14_0 >> 8) & 0x7f;
    buf[3] = (buf[3] << 1) | 0x01; // marker
    buf[3] = ((ts14_0 >> 8) & 0x7f) << 1 | 0x01;
    buf[4] = (ts14_0 & 0xff) << 1 | 0x01;

    return buf;
  }

  // ==================== TS 包封装 ====================

  /**
   * 将 PES 数据分割为 188 字节 TS 包
   * @param pid 包标识符（视频 0x0100, 音频 0x0101）
   * @param pes 完整的 PES 包数据
   * @param pcr PCR 时钟值（-1 表示不含 PCR）
   * @param hasPCR 是否包含 PCR adaptation field
   * @param startCounter 起始连续性计数器值
   * @returns TS 包数组
   */
  private writePackets(
    pid: number,
    pes: Buffer,
    pcr: number,
    hasPCR: boolean,
    startCounter: number,
  ): Buffer[] {
    const packets: Buffer[] = [];
    let pesOffset = 0;
    let counter = startCounter & 0x0f;
    let firstPacket = true;

    while (pesOffset < pes.length) {
      const packet = Buffer.alloc(TS_PACKET_SIZE, 0xff);
      let offset = 0;
      let packetAdaptStart = -1; // 记录 adaptation field 起始位置（用于后续填充）

      // TS 包头（4 字节）
      packet[offset++] = SYNC_BYTE;
      // transport_error(0) + payload_unit_start(1=首包) + priority(0) + PID(13 bits)
      const pusi = firstPacket ? 0x40 : 0x00;
      packet[offset++] = pusi | ((pid >> 8) & 0x1f);
      packet[offset++] = pid & 0xff;

      // adaptation_field_control + continuity_counter
      if (firstPacket && hasPCR) {
        // 首包：带 adaptation field（含 PCR）+ payload
        // scrambling(00) + adaptation(11=both) + counter
        packet[offset++] = 0x30 | (counter & 0x0f);

        // Adaptation field
        packetAdaptStart = offset;
        // adaptation_field_length：PCR(6 bytes) + length 字段本身(1 byte)
        packet[offset++] = 7; // adaptation_field_length = 7
        // flags: discontinuity(0) + random_access(1) + PCR(1) = 0x50
        packet[offset++] = 0x50;

        // PCR（6 字节 = 33 bits base + 6 reserved + 9 bits extension）
        // PCR_base = PTS (same as PTS for no B-frames)
        this.writePCR(packet, offset, pcr);
        offset += 6;

        firstPacket = false;
      } else {
        // 后续包：仅 payload
        packet[offset++] = 0x10 | (counter & 0x0f);
        firstPacket = false;
      }

      counter = (counter + 1) & 0x0f;

      // 计算此包可用 payload 空间
      const availableSpace = TS_PACKET_SIZE - offset;
      const remainingPES = pes.length - pesOffset;

      if (remainingPES < availableSpace) {
        // 最后一个包：需要 stuffing 填充到 188 字节
        // 插入 adaptation field 用于填充
        // 重新设置 adaptation_field_control 为 11 (adaptation + payload)
        packet[3] = (packet[3] & 0xf0) | 0x30 | (packet[3] & 0x0f);
        // 修正：保留原有 counter，只改 adaptation control
        const savedCounter = packet[3] & 0x0f;
        const savedAdaptCtrl = hasPCR && packets.length === 0 ? 0x30 : 0x30;
        packet[3] = savedAdaptCtrl | savedCounter;

        // 如果已经有 adaptation field（首包含 PCR），则扩展它
        if (hasPCR && packets.length === 0) {
          // 已有 8 字节 adaptation，需要扩展
          const oldAdaptLen = 7;
          const newAdaptLen = oldAdaptLen + (availableSpace - remainingPES);
          packet[packetAdaptStart] = newAdaptLen;
          // stuffing bytes 在 adaptation field 尾部（已经是 0xff）
          const stuffStart = packetAdaptStart + 1 + newAdaptLen;
          // PES data 从 stuffStart 开始
          pes.copy(packet, stuffStart, pesOffset, pesOffset + remainingPES);
          pesOffset += remainingPES;
        } else {
          // 新 adaptation field 用于填充
          const adaptFieldLen = availableSpace - remainingPES - 1;
          packet[offset++] = adaptFieldLen; // adaptation_field_length
          if (adaptFieldLen > 0) {
            packet[offset++] = 0x00; // flags = 0
            // 剩余字节已是 0xff（stuffing bytes）
            offset += adaptFieldLen - 1;
          }
          pes.copy(packet, offset, pesOffset, pesOffset + remainingPES);
          pesOffset += remainingPES;
        }
      } else {
        // 满包：直接复制 PES 数据
        pes.copy(packet, offset, pesOffset, pesOffset + availableSpace);
        pesOffset += availableSpace;
      }

      packets.push(packet);
    }

    return packets;
  }

  /**
   * 写入 PCR 值（6 字节）
   * PCR = program_clock_reference_base(33 bits) × 300 + program_clock_reference_extension(9 bits)
   * 简化：extension = 0
   */
  private writePCR(buf: Buffer, offset: number, pcr90k: number): void {
    // PCR base (33 bits): pcr90k 就是 90kHz 时钟值
    // PCR = base * 300 + extension
    // 所以 base = pcr90k, extension = 0
    const base = pcr90k;
    const extension = 0;

    // Byte 0-3: base 高 32 位
    // 由于 JS 位运算限制 32 位，使用乘除法处理 33 位
    const baseHigh = Math.floor(base / 0x100000000); // bit 32
    const baseLow = base >>> 0; // bits 31-0

    buf[offset] = (baseLow >>> 25) & 0xff;     // base[32:25]
    buf[offset + 1] = (baseLow >>> 17) & 0xff; // base[24:17]
    buf[offset + 2] = (baseLow >>> 9) & 0xff;  // base[16:9]
    buf[offset + 3] = (baseLow >>> 1) & 0xff;  // base[8:1]

    // Byte 4: base[0](1) + reserved(6=111111) + extension[8](1)
    buf[offset + 4] = ((baseLow & 0x01) << 7) | 0x7e | ((extension >> 8) & 0x01);

    // Byte 5: extension[7:0]
    buf[offset + 5] = extension & 0xff;
  }

  // ==================== AAC ADTS 头 ====================

  /**
   * 为 AAC 裸帧添加 ADTS 头
   * ADTS 头 7 字节（无 CRC）：
   *   syncword(12=0xfff) + ID(1=0=MPEG-4) + layer(2=00) + protection_absent(1=1)
   *   profile(2=01=AAC-LC) + sampling_freq_index(4) + private(1=0) + channel_config(3)
   *   original(1=0) + home(1=0) + copyright_id(1=0) + copyright_start(1=0)
   *   frame_length(13) + buffer_fullness(11=0x7ff) + num_raw_blocks(2=0)
   *
   * @param rawData 裸 AAC 帧数据
   * @returns 带 ADTS 头的完整帧
   */
  private wrapADTS(rawData: Buffer): Buffer {
    const ADTS_HEADER_SIZE = 7;
    const frameLength = ADTS_HEADER_SIZE + rawData.length;

    const header = Buffer.alloc(ADTS_HEADER_SIZE);

    // 采样率索引（MPEG-4 标准表）
    const sampleRateTable = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
    let freqIdx = sampleRateTable.indexOf(this.sampleRate);
    if (freqIdx === -1) freqIdx = 3; // 默认 48000

    const profile = 1; // AAC-LC (profile - 1 = 1, 因为 ADTS profile 字段是 MPEG profile - 1)
    const chanCfg = this.channels; // 1=mono, 2=stereo

    // Byte 0: syncword[11:4]
    header[0] = 0xff;
    // Byte 1: syncword[3:0](=1111) + ID(0=MPEG-4) + layer(00) + protection_absent(1)
    header[1] = 0xf1;
    // Byte 2: profile(2) + sampling_freq_index(4) + private(0) + channel_config[2](MSB)
    header[2] = ((profile & 0x03) << 6) | ((freqIdx & 0x0f) << 2) | ((chanCfg >> 2) & 0x01);
    // Byte 3: channel_config[1:0](2) + original(0) + home(0) + copyright_id(0) + copyright_start(0) + frame_length[12:11](2)
    header[3] = ((chanCfg & 0x03) << 6) | ((frameLength >> 11) & 0x03);
    // Byte 4: frame_length[10:3]
    header[4] = (frameLength >> 3) & 0xff;
    // Byte 5: frame_length[2:0](3) + buffer_fullness[10:6](5)
    header[5] = ((frameLength & 0x07) << 5) | 0x1f;
    // Byte 6: buffer_fullness[5:0](6) + num_raw_blocks(2=0)
    header[6] = 0xfc;

    return Buffer.concat([header, rawData]);
  }
}

// ==================== CRC32 (MPEG-2) ====================

/** MPEG-2 CRC32 查找表（多项式 0x04C11DB7） */
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let crc = i << 24;
    for (let j = 0; j < 8; j++) {
      crc = (crc & 0x80000000) ? ((crc << 1) ^ 0x04C11DB7) : (crc << 1);
    }
    table[i] = crc >>> 0;
  }
  return table;
})();

/**
 * 计算 MPEG-2 CRC32
 * @param buf 数据缓冲区
 * @param start 起始偏移
 * @param end 结束偏移（不含）
 */
function crc32Mpeg2(buf: Buffer, start: number, end: number): number {
  let crc = 0xffffffff;
  for (let i = start; i < end; i++) {
    crc = ((crc << 8) ^ CRC32_TABLE[((crc >>> 24) ^ buf[i]) & 0xff]) >>> 0;
  }
  return crc;
}
