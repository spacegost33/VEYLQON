import test from 'node:test';
import assert from 'node:assert/strict';
import {DOCUMENT_MAX_BYTES,documentBytes,reviewedDocument,validExportFilename} from '../src/air-document-policy.mjs';
test('document filenames are local single supported filename suggestions, never paths',()=>{
 for(const name of ['air-note.txt','My study.csv','source.py','readme.MD','code.tsx'])assert.equal(validExportFilename(name),true,name);
 for(const name of ['../a.txt','/tmp/a.txt','x\\a.txt','a.txt.exe','a.exe','.env','a.pdf','a.docx','a.png','x.txt\n','a\u202e.txt','content://provider/doc/x.txt','x'.repeat(65)+'.txt'])assert.equal(validExportFilename(name),false,name);
});
test('byte bounds count actual multibyte UTF-8 and preserve exact reviewed text',()=>{
 for(const value of ['','ASCII\r\n\t','ನಮಸ್ಕಾರ','🙂😀','A\uFEFF','a'.repeat(DOCUMENT_MAX_BYTES),'🙂'.repeat(8192)])assert.equal(documentBytes(value),Buffer.byteLength(value,'utf8'));
 for(const value of ['a'.repeat(DOCUMENT_MAX_BYTES+1),'🙂'.repeat(8193),'a\u0000','bad\u007f','bad\u0081','abc\u202e','abc\u2066','\uD800','\uDC00'])assert.equal(documentBytes(value),null);
 const content='let x=1;\r\nconsole.log(x);';
 assert.deepEqual(reviewedDocument('file.js',content),{filename:'file.js',content,bytes:Buffer.byteLength(content)});
 assert.ok(Object.isFrozen(reviewedDocument('file.js',content)));
 assert.equal(reviewedDocument('../file.js',content),null);
});
