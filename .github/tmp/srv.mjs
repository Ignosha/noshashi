import http from "node:http"; import h from "../../api/tools.js";
http.createServer((q,s)=>{const c=[];q.on("data",d=>c.push(d));q.on("end",()=>{const b=Buffer.concat(c).toString();q.body=b;q.query={tool:"mcp"};s.status=c=>{s.statusCode=c;return s};s.json=o=>{s.setHeader("Content-Type","application/json");s.end(JSON.stringify(o));return s};h(q,s)})}).listen(8765)
