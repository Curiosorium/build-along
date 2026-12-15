import test from 'node:test';
import assert from 'node:assert/strict';
import {TERMS,termById,termSegments} from './public/glossary.js';
test('beginner definitions distinguish normal direction and coplanarity',()=>{
  assert.match(termById('normal').plain,/垂直/);
  assert.match(termById('coplanar').note,/平行/);
  assert.match(termById('sample').note,/不等于/);
  assert.equal(new Set(TERMS.map(term=>term.id)).size,TERMS.length);
});
test('terminology links preserve text, prefer complete aliases and support multiple words',()=>{
  const text='比较法向量、共面与裸边，查看闭合子环。';
  const parts=termSegments(text);assert.equal(parts.map(p=>p.text).join(''),text);
  assert.deepEqual(parts.filter(p=>p.id).map(p=>p.id),['normal','coplanar','naked-edge','loop']);
});
