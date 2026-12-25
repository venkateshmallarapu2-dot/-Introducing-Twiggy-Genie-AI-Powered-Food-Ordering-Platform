import http from "http";
function post(url, headers, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const opts = { hostname:u.hostname, port:Number(u.port), path:u.pathname, method:"POST",
      headers:{"Content-Type":"application/json","Accept":"application/json, text/event-stream",...headers}};
    const req = http.request(opts, res => { let d=""; res.on("data",c=>d+=c); res.on("end",()=>resolve({status:res.statusCode,headers:res.headers,body:d})); });
    req.on("error",reject); req.write(JSON.stringify(body)); req.end();
  });
}
const reg = await post("http://localhost:4000/api/v1/auth/register",{},{email:"mcpt"+Date.now()+"@t.test",password:"Mcp1234!",name:"MCPTool",city:"Bengaluru",diet:"veg",allergens:["peanut"]});
const tok = JSON.parse(reg.body).token;
const init = await post("http://localhost:4001/mcp",{"x-user-token":tok},{jsonrpc:"2.0",id:1,method:"initialize",params:{protocolVersion:"2024-11-05",capabilities:{},clientInfo:{name:"t",version:"1"}}});
const sid = init.headers["mcp-session-id"];
const sr = await post("http://localhost:4001/mcp",{"x-user-token":tok,"mcp-session-id":sid},{jsonrpc:"2.0",id:3,method:"tools/call",params:{name:"search_restaurants",arguments:{city:"Bengaluru",is_open:true,limit:3}}});
const d1 = sr.body.split("\n").find(l=>l.startsWith("data:"));
const rests = JSON.parse(JSON.parse(d1.replace("data:","").trim()).result.content[0].text);
console.log("search_restaurants total="+rests.total+" returned="+rests.restaurants.length);
const rid = rests.restaurants[0].id;
const gm = await post("http://localhost:4001/mcp",{"x-user-token":tok,"mcp-session-id":sid},{jsonrpc:"2.0",id:4,method:"tools/call",params:{name:"get_menu",arguments:{restaurant_id:rid,veg_type:"veg",allergen_free:"peanut"}}});
const d2 = gm.body.split("\n").find(l=>l.startsWith("data:"));
const menu = JSON.parse(JSON.parse(d2.replace("data:","").trim()).result.content[0].text);
const hasPeanut = menu.dishes.some(d=>d.allergens&&d.allergens.includes("peanut"));
console.log("get_menu dishes="+menu.dishes.length+" any_peanut="+hasPeanut);
console.log(hasPeanut?"FAIL allergen filter":"PASS allergen filter");
