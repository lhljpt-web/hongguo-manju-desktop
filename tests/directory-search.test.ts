import test from 'node:test';
import assert from 'node:assert/strict';
import {collectCovers,directoryPage} from '../src/main/directory-search';

const id='7695370827507698713';
const item={id,title:'末世求生',episode_count:42,description:'测试'};
test('search covers match exact 64-bit series IDs and duplicate cards collapse',()=>{
 const covers=new Map<string,string>();
 collectCovers(Buffer.from('{"search_tabs":[{"data":[{"video_data":['+
  '{"video_detail":{"series_id":7695370827507698713,"series_cover":"https://img.example/a"}},'+
  '{"video_detail":{"series_id":7695370827507698714,"series_cover":"https://img.example/b"}}]}]}]}'),covers);
 const page=directoryPage('末世',0,{items:[item,item],cursor:'43',has_more:true},covers);
 assert.deepEqual(page.items,[{id,title:item.title,cover:'https://img.example/a',description:'测试',total:42}]);
 assert.equal(page.nextOffset,43);
});
test('directory rejects nonadvancing continuations and invalid IDs, and accepts a final partial page',()=>{
 const covers=new Map<string,string>();
 for(const cursor of ['0','40','abc',undefined])assert.throws(()=>directoryPage('末世',40,{items:[item],cursor,has_more:true},covers),{code:'INVALID_PAGINATION'});
 assert.throws(()=>directoryPage('末世',40,{items:[{...item,id:'oops'}],has_more:false},covers),{code:'INVALID_SEARCH_DATA'});
 assert.equal(directoryPage('末世',40,{items:[item],has_more:false},covers).hasMore,false);
});
test('end of list with no items is a valid last page',()=>{
 const page=directoryPage('末世',40,JSON.parse('{"items":null,"has_more":false}'),new Map());
 assert.deepEqual(page.items,[]);
 assert.equal(page.hasMore,false);
});
