import {test} from 'node:test';
import assert from 'node:assert/strict';
import {coverResponse} from '../src/main/cover';

test('cover handler only accepts HTTPS image host paths for HEIC files',async()=>{
 for(const address of ['manju-cover://example.org/a.heic','manju-cover://p3-reading-sign.fqnovelpic.com.example.org/a.heic','manju-cover://p3-reading-sign.fqnovelpic.com/x.html']){
  const response=await coverResponse(new Request(address),'unused');
  assert.equal(response.status,400);
 }
});
