import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {writePortableZip} from './portable-zip.mjs';

test('Mac ZIP preserves Unicode paths, executable permissions and empty workflow directories',()=>{
  const parent=fs.mkdtempSync(path.join(os.tmpdir(),'opencode','mac-zip-test-'));
  try{
    const root=path.join(parent,'演示包');fs.mkdirSync(path.join(root,'本地流程'),{recursive:true});fs.writeFileSync(path.join(root,'启动.command'),'#!/bin/bash\necho ok\n');
    const zip=path.join(parent,'test.zip');writePortableZip(root,zip);
    const bytes=fs.readFileSync(zip);let found=false;
    for(let p=0;p<bytes.length-46;p++)if(bytes.readUInt32LE(p)===0x02014b50){const len=bytes.readUInt16LE(p+28),name=bytes.subarray(p+46,p+46+len).toString();if(name.endsWith('启动.command')){assert.equal((bytes.readUInt32LE(p+38)>>>16)&0o777,0o755);assert.equal(bytes.readUInt16LE(p+8)&0x800,0x800);found=true}}
    assert.equal(found,true);
    const output=path.join(parent,'unpacked');fs.mkdirSync(output);
    const result=spawnSync(process.platform==='win32'?'tar.exe':'tar',['-x','-f',zip,'-C',output],{encoding:'utf8'});assert.equal(result.status,0,result.stderr);
    assert.equal(fs.readFileSync(path.join(output,'演示包/启动.command'),'utf8'),'#!/bin/bash\necho ok\n');assert.equal(fs.statSync(path.join(output,'演示包/本地流程')).isDirectory(),true);
  }finally{fs.rmSync(parent,{recursive:true,force:true})}
});
