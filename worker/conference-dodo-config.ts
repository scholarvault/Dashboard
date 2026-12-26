/** The same explicit provider configuration for checkout creation and receipt
 * verification. Never guess live mode or mix one pair's key with another mode. */
type ConfigInput={
 DODO_PAYMENTS_API_KEY?:unknown;DODO_PAYMENTS_ENVIRONMENT?:unknown;DODO_API_KEY?:unknown;DODO_MODE?:unknown;
};
export type ConferenceDodoConfig={key:string;environment:"live_mode"|"test_mode";base:string};
const text=(v:unknown)=>typeof v==="string"?v.trim():"";
const present=(v:unknown)=>v!==undefined&&v!==null&&v!=="";
export function resolveConferenceDodoConfig(env:ConfigInput):ConferenceDodoConfig|null{
 const legacyKey=text(env.DODO_PAYMENTS_API_KEY),legacyMode=text(env.DODO_PAYMENTS_ENVIRONMENT);
 const dashboardKey=text(env.DODO_API_KEY),dashboardMode=text(env.DODO_MODE);
 const legacyPresent=present(env.DODO_PAYMENTS_API_KEY)||present(env.DODO_PAYMENTS_ENVIRONMENT);
 const dashboardPresent=present(env.DODO_API_KEY)||present(env.DODO_MODE);
 const dashboardEnvironment=dashboardMode==="live"?"live_mode":dashboardMode==="test"?"test_mode":null;
 let key:string,environment:"live_mode"|"test_mode";
 if(legacyPresent){
   if(!legacyKey||(legacyMode!=="live_mode"&&legacyMode!=="test_mode"))return null;
   // Complete legacy pair wins; a conflicting explicit Dashboard mode is not
   // safe to guess. Distinct API keys may be intentional, so both callers use
   // this exact legacy key instead of combining credentials.
   if(dashboardPresent&&(!dashboardKey||!dashboardEnvironment||dashboardEnvironment!==legacyMode))return null;
   key=legacyKey;environment=legacyMode;
 }else{
   if(!dashboardKey||!dashboardEnvironment)return null;
   key=dashboardKey;environment=dashboardEnvironment;
 }
 if((key.startsWith("dodo_test_")&&environment!=="test_mode")||(key.startsWith("dodo_live_")&&environment!=="live_mode"))return null;
 return {key,environment,base:environment==="live_mode"?"https://live.dodopayments.com":"https://test.dodopayments.com"};
}
