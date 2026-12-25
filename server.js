const http=require("http"), fs=require("fs"), path=require("path");
const types={"index.html":"text/html","style.css":"text/css","app.js":"text/javascript","pricing.js":"text/javascript","logo.webp":"image/webp"};
http.createServer((req,res)=>{
  const name=req.url.split("?")[0].slice(1)||"index.html";
  if(!Object.hasOwn(types,name)){res.writeHead(404); return res.end("Not found");}
  res.writeHead(200,{"Content-Type":types[name]});
  fs.createReadStream(path.join(__dirname,name)).pipe(res);
}).listen(process.env.PORT||3000);
