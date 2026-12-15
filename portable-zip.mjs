import fs from 'node:fs';
import path from 'node:path';
import {deflateRawSync,crc32} from 'node:zlib';

// ZIP with UTF-8 names and Unix execution bits, including when built on Windows.
export function writePortableZip(root,filename){
  const entries=[],central=[],fd=fs.openSync(filename,'w');let offset=0;
  const write=bytes=>{fs.writeSync(fd,bytes);offset+=bytes.length};
  function walk(folder){for(const item of fs.readdirSync(folder,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
    const file=path.join(folder,item.name),relative=path.relative(path.dirname(root),file).replaceAll('\\','/');
    if(item.isSymbolicLink())throw Error('Unexpected symlink: '+relative);
    entries.push({file,name:relative+(item.isDirectory()?'/':''),directory:item.isDirectory()});if(item.isDirectory())walk(file);
  }}
  entries.push({file:root,name:path.basename(root)+'/',directory:true});walk(root);
  const now=new Date(),time=(now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1),date=((now.getFullYear()-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate();
  try{
    for(const entry of entries){
      const name=Buffer.from(entry.name,'utf8'),raw=entry.directory?Buffer.alloc(0):fs.readFileSync(entry.file);
      const compressed=entry.directory?raw:deflateRawSync(raw,{level:6}),crc=crc32(raw),start=offset;
      const executable=/\.command$|\/node$|\/codex\/bin\/|\/codex\/codex-path\/|\/codex\/codex-resources\/.*(?:host|runner)$/.test(entry.name);
      const mode=entry.directory?0o40755:executable?0o100755:0o100644;
      if(compressed.length>0xffffffff||offset>0xffffffff)throw Error('Archive needs ZIP64');
      const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(0x800,6);local.writeUInt16LE(entry.directory?0:8,8);local.writeUInt16LE(time,10);local.writeUInt16LE(date,12);local.writeUInt32LE(crc,14);local.writeUInt32LE(compressed.length,18);local.writeUInt32LE(raw.length,22);local.writeUInt16LE(name.length,26);
      write(local);write(name);write(compressed);
      const header=Buffer.alloc(46);header.writeUInt32LE(0x02014b50);header.writeUInt16LE(0x0314,4);header.writeUInt16LE(20,6);header.writeUInt16LE(0x800,8);header.writeUInt16LE(entry.directory?0:8,10);header.writeUInt16LE(time,12);header.writeUInt16LE(date,14);header.writeUInt32LE(crc,16);header.writeUInt32LE(compressed.length,20);header.writeUInt32LE(raw.length,24);header.writeUInt16LE(name.length,28);header.writeUInt32LE(((mode<<16)|(entry.directory?16:0))>>>0,38);header.writeUInt32LE(start,42);central.push(header,name);
    }
    const centralStart=offset;for(const bytes of central)write(bytes);const centralSize=offset-centralStart;
    const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(centralSize,12);end.writeUInt32LE(centralStart,16);write(end);
  }finally{fs.closeSync(fd)}
  return {files:entries.length,bytes:offset};
}
