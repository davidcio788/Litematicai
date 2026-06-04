class NBTWriter {
constructor() { this.data = []; }
static TAG_End = 0; static TAG_Byte = 1; static TAG_Short = 2;
static TAG_Int = 3; static TAG_Long = 4; static TAG_Float = 5;
static TAG_Double = 6; static TAG_Byte_Array = 7; static TAG_String = 8;
static TAG_List = 9; static TAG_Compound = 10; static TAG_Int_Array = 11;
static TAG_Long_Array = 12;

writeByte(v) { this.data.push(v & 0xff); }
writeShort(v) { this.data.push((v >> 8) & 0xff, v & 0xff); }
writeInt(v) { this.data.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff); }
writeLong(v) {
const big = typeof v === 'bigint' ? v : BigInt(v);
for (let i = 7; i >= 0; i--) this.data.push(Number((big >> BigInt(i * 8)) & 0xffn));
}
writeFloat(v) {
const buf = new ArrayBuffer(4);
new Float32Array(buf)[0] = v;
new Uint8Array(buf).forEach(b => this.data.push(b));
}
writeDouble(v) {
const buf = new ArrayBuffer(8);
new Float64Array(buf)[0] = v;
new Uint8Array(buf).forEach(b => this.data.push(b));
}
writeString(v) {
const utf8 = new TextEncoder().encode(v);
this.writeShort(utf8.length);
utf8.forEach(b => this.data.push(b));
}
writeTagHeader(type, name) {
this.writeByte(type);
if (type !== NBTWriter.TAG_End) this.writeString(name);
}
writeByteTag(name, v) { this.writeTagHeader(NBTWriter.TAG_Byte, name); this.writeByte(v); }
writeShortTag(name, v) { this.writeTagHeader(NBTWriter.TAG_Short, name); this.writeShort(v); }
writeIntTag(name, v) { this.writeTagHeader(NBTWriter.TAG_Int, name); this.writeInt(v); }
writeLongTag(name, v) { this.writeTagHeader(NBTWriter.TAG_Long, name); this.writeLong(v); }
writeFloatTag(name, v) { this.writeTagHeader(NBTWriter.TAG_Float, name); this.writeFloat(v); }
writeStringTag(name, v) { this.writeTagHeader(NBTWriter.TAG_String, name); this.writeString(v); }
beginCompound(name) { this.writeTagHeader(NBTWriter.TAG_Compound, name); }
endCompound() { this.writeByte(NBTWriter.TAG_End); }
beginList(name, type, count) {
this.writeTagHeader(NBTWriter.TAG_List, name);
this.writeByte(type); this.writeInt(count);
}
writeIntArrayTag(name, arr) {
this.writeTagHeader(NBTWriter.TAG_Int_Array, name);
this.writeInt(arr.length); arr.forEach(v => this.writeInt(v));
}
writeLongArrayTag(name, arr) {
this.writeTagHeader(NBTWriter.TAG_Long_Array, name);
this.writeInt(arr.length); arr.forEach(v => this.writeLong(v));
}
toBuffer() { return new Uint8Array(this.data); }
}
