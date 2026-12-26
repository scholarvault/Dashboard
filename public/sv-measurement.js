/* The existing GA4 website stream is used only inside this empty, fixed-URL document.
 * No tag is loaded in the private research workspace. Parent supplies allowlisted data only.
 */
(function(){
  "use strict";
  var ID="G-NBGSGZV5D1", active=false, configured=false;
  function consent(){try{return window.parent!==window&&location.origin==="https://app.scholarvault.in"&&localStorage.getItem("sv-internal")!=="1"&&JSON.parse(localStorage.getItem("sv:cookies")||"null")?.analytics===true}catch(e){return false}}
  function init(data){
    if(!consent())return false;
    if(active)return true;
    window["ga-disable-"+ID]=false;
    window.dataLayer=window.dataLayer||[];
    window.gtag=function(){window.dataLayer.push(arguments)};
    window.gtag("consent","default",{analytics_storage:"denied",ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied"});
    window.gtag("consent","update",{analytics_storage:"granted",ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied"});
    window.gtag("js",new Date());
    window.gtag("config",ID,Object.assign({},data,{send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false,cookie_domain:"none",cookie_prefix:"svapp"}));
    if(!configured){var script=document.createElement("script");script.async=true;script.src="https://www.googletagmanager.com/gtag/js?id="+ID;script.referrerPolicy="no-referrer";document.head.appendChild(script);configured=true}
    active=true;return true;
  }
  function disable(){window["ga-disable-"+ID]=true;if(active)window.gtag("consent","update",{analytics_storage:"denied",ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied"});active=false;}
  function send(name,data){
    if(!consent()||!active)return false;
    if(!["page_view","sign_up","abstract_submission_completed","registration_created","research_tool_completed","purchase"].includes(name))return false;
    data=JSON.parse(JSON.stringify(data));
    if(name==="page_view")window.gtag("set",data);
    window.gtag("event",name,data);return true;
  }
  window.SVMeasurement={init:init,disable:disable,send:send};
})();
