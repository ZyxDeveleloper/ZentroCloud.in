// EDIT PLANS AND PRICES HERE
const DISCORD = "https://discord.gg/avqj88nmaM";
const vps = prices => [[8,2,40],[16,4,80],[32,8,160],[48,12,200],[64,14,256]].map((s,i)=>({
  name:"VPS-"+(i+1), price:prices[i], specs:[s[0]+" GB RAM", s[1]+" vCore", s[2]+" GB storage", "1 dedicated IPv4"]}));
const mc = [["Starter",2,70,5,25],["Basic",4,100,10,50],["Standard",6,100,10,80],["Advanced",8,200,20,120],["Pro",12,200,25,170],["Premium",16,300,30,250],["Ultra",24,400,40,350],["Extreme",32,600,50,450],["Ultimate",64,1000,100,600]]
  .map(([name,r,c,d,price])=>({name, price, specs:[r+" GB RAM", c+"% CPU", d+" GB NVMe disk"]}));
const PLANS = {
  "Minecraft": {note:"AMD Ryzen 9, Indian location, NVMe storage, Java and Bedrock.", list:mc},
  "Intel VPS": {note:"Intel Platinum 8269CY. Extra IPv4: ₹180.", list:vps([150,200,450,600,800])},
  "AMD VPS":   {note:"AMD EPYC 9 series. Extra IPv4: ₹180.", list:vps([200,400,650,800,1200])}
};
if(typeof module!=="undefined") module.exports=PLANS;
