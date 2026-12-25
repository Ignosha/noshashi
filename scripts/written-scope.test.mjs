import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

test('written terms match the selected workflow across preview, email and file', async () => {
  const read = path => readFileSync(new URL('../site/' + path, import.meta.url),'utf8');
  const html = read('enterprise/index.html');
  assert.ok(read('pricing/index.html').includes('/enterprise/#written-scope'));
  assert.ok(html.includes('/assets/written-scope.js'));
  const nodes = {};
  for (const [,id] of html.matchAll(/id="scope-([a-z]+)"/g)) {
    nodes[id] = {addEventListener(event, fn){this[event] = fn;}};
  }
  const options = [...html.matchAll(/<option value="(\w+)">([^<]+)<\/option>/g)];
  const terms = {protect:'/v1/protect/reconcile',desk:'$40,000',enterprise:'$120,000',embed:'redistribution'};
  const select = i => {
    const [,value,text] = options[i];
    Object.assign(nodes.product,{value,selectedOptions:[{text}]});
  };
  select(0);
  let saved;
  const document = {
    getElementById: id => nodes[id.slice(6)],
    createElement: () => ({click(){saved=this;}})
  };
  runInNewContext(read('assets/written-scope.js'),{
    document,window:{addEventListener(){}},Blob,setTimeout(){},
    URL:{createObjectURL: blob => blob}
  });
  assert.equal(options.length,4);
  assert.equal(nodes.save.hidden,false);
  for (let i=0;i<options.length;i++) {
    if(i){select(i);nodes.product.change();}
    const key=nodes.product.value;
    const text=nodes.text.value;
    assert.ok(text.includes(terms[key]));
    assert.equal(text.includes('/v1/protect/reconcile'),key==='protect');
    const email=new URL(nodes.email.href);
    assert.equal(email.protocol,'mailto:');
    assert.equal(email.pathname,'institutions@noshashi.app');
    assert.equal(email.searchParams.get('body'),text);
    nodes.save.click();
    assert.equal(saved.download,'NOSHASHI-'+key+'-request.txt');
    assert.equal(await saved.href.text(),text);
  }
});
