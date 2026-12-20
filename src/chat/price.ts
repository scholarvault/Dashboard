import {helpAnswers} from "../app/help/answers";
const answers=helpAnswers("research",false);
export function prepareFiles(files:{name?:string;text?:string}[]){
  let room=30000;
  return files.slice(0,3).flatMap(f=>{
    const text=String(f.text??"").slice(0,room);
    if(!text.trim())return [];
    room-=text.length;
    return [{name:String(f.name??"file").slice(0,120),text}];
  });
}
// The browser quotes and the Worker enforces the same tariff. Long context never silently raises a bill.
export function creditQuote(mode:string,text:string,files:number,chars:number) {
  if(!files && mode==="ask" && freeHelp(text))return 0;
  const length=Math.min(30000,chars)+Math.min(20000,text.length);
  const doc=files?length>18000||files===3?5:length>6000||files>1?3:2:1;
  if(mode==="deep")return length>20000?25:length>6000?15:10;
  if(mode==="review")return length>12000||files>=2?8:5;
  if(mode==="advanced"||mode==="integrity")return length>8000||files>=2?5:3;
  if(mode==="cite")return Math.max(doc,text.trim().split(/\n+/).length>5?2:1);
  return Math.max(doc,text.length>6000?3:1);
}

export function freeHelp(text:string) {
  const q=text.trim().toLowerCase().replace(/[?.!]+$/, "");
  if (/^(who are you|what is scholarvault ai|what model are you)$/.test(q))return "I’m ScholarVault AI, a research assistant. I use DeepSeek Flash and Sarvam models through Sarvam, depending on the task. I can help with research code, literature, citations and conference checks.";
  if (/^(where (are|can i find) my|how (can|do) i (download|share|find) my) certificates?$/.test(q))return "Open Certificates in your research workspace. Choose the issued certificate to preview, download or share it. If it is missing, check which email you used to register.";
  if (/^(how (can|do) i (buy|add|check) (ai )?credits|where are my credits)$/.test(q))return "Tap the credit ring beside Send in Ask AI to review your balance and available packs. You can also open Plan and billing in Settings.";
  if (/^(where (is|are) (my )?(profile|settings)|how (can|do) i edit my profile)$/.test(q))return "Open your account menu, then Settings → Account → Edit profile.";
  if (/^(how (do|can) i (check|verify) a conference|where is conference check)$/.test(q))return "Open Research tools → Conference check and paste the official conference URL. Review the evidence and verify the publisher before paying.";
  return answers.find(a=>a.question.toLowerCase().replace(/[?.!]+$/,"")===q)?.answer??"";
}
