/**
 * The Virtual Stage in ScholarVault's clothes: RealtimeKit's design tokens set
 * from our own (src/index.css), applied with provideRtkDesignSystem on the
 * room's root element only, so nothing else on the page changes.
 *
 * Cream and ink, as everywhere else: the UI Kit's "brand" (primary buttons,
 * active toggles, focus) is ink, not amber; amber stays rare. Video tiles sit
 * on warm near-black, like the green room in the meeting composer.
 */
import {useEffect,useState} from "react";
import type { provideRtkDesignSystem } from "@cloudflare/realtimekit-react-ui";

type Tokens = Parameters<typeof provideRtkDesignSystem>[1];

export const STAGE_TOKENS: Tokens = {
  theme: "light",
  fontFamily: '"Inter Variable", ui-sans-serif, system-ui, sans-serif',
  borderRadius: "extra-rounded",
  borderWidth: "thin",
  spacingBase: 4,
  colors: {
    // ink, light to dark (--ink-3, --ink-2, --ink)
    brand: { 300: "#8E897E", 400: "#5E5A51", 500: "#1B1A17", 600: "#141310", 700: "#0D0C0A" },
    // --paper, --sunken, --line, --line-strong, one step darker
    background: { 1000: "#FAF8F4", 900: "#F3F0EA", 800: "#E9E5DD", 700: "#D9D3C7", 600: "#C9C2B4" },
    text: "#1B1A17",
    "text-on-brand": "#FAF8F4",
    "video-bg": "#24211D",
    danger: "#B3412E",
    success: "#2E7D4F",
    warning: "#B7791F",
  },
};

/**
 * In the call itself the room goes dark, video first, as Meet and Zoom do: the
 * light tokens above stay for the green room and waiting room. Our dark theme's
 * colours (src/index.css .dark), with cream as the "brand" (active toggles),
 * so it is still ink-on-cream, turned over.
 */
export const LIVE_TOKENS: Tokens = {
  ...STAGE_TOKENS,
  theme: "dark",
  colors: {
    // cream, dim to bright (--ink-3, --ink-2, --ink in dark)
    brand: { 300: "#847E72", 400: "#B4ADA0", 500: "#F1EDE5", 600: "#E4DED3", 700: "#D6CFC2" },
    // dark --paper, --surface, --sunken, --line, --line-strong
    background: { 1000: "#151412", 900: "#1C1B18", 800: "#23211D", 700: "#2E2B26", 600: "#3B3832" },
    text: "#F1EDE5",
    "text-on-brand": "#151412",
    "video-bg": "#1C1B18",
    danger: "#D2553F",
    success: "#6CC08F",
    warning: "#E3B05C",
  },
};

/** Read the user's existing appearance preference, including when it changes mid-call.
 * Live rooms are video-first dark; the selected OLED/highlight still applies. */
type Skin = "light" | "dark" | "oled";
const HIGHLIGHTS:Record<string,[string,string]> = {Gold:["#b06e16","#e0a145"],Cyan:["#006c75","#00f2f5"],Mint:["#006b4b","#5ee4b6"],Blue:["#2459ad","#80baff"],Violet:["#6941ad","#bf9fff"],Rose:["#a12d58","#ff92b4"]};
function readPreference() {
  const root=typeof document!=="undefined"?document.documentElement:null;
  return {dark:!!root?.classList.contains("dark"),oled:!!root?.classList.contains("sv-oled"),highlight:root?.dataset.highlight??"Gold",contrast:root?.hasAttribute("data-a11y-contrast")??false};
}
export function useStageAppearance(live:boolean) {
  const [pref,setPref]=useState(readPreference);
  useEffect(()=>{
    const root=document.documentElement;
    const sync=()=>setPref(prev=>{const next=readPreference();return Object.keys(next).every(k=>next[k as keyof typeof next]===prev[k as keyof typeof prev])?prev:next;});
    const observer=new MutationObserver(sync);observer.observe(root,{attributes:true,attributeFilter:["class","data-highlight","data-accent","data-a11y-contrast"]});sync();return ()=>observer.disconnect();
  },[]);
  const dark=live||pref.dark;
  const skin:Skin=dark?(pref.oled?"oled":"dark"):"light";
  const accent=(HIGHLIGHTS[pref.highlight]??HIGHLIGHTS.Gold)[dark?1:0];
  return {dark,skin,accent,contrast:pref.contrast};
}
export function stageTokens(skin:Skin,accent:string):Tokens {
  const base=skin==="light"?STAGE_TOKENS:LIVE_TOKENS;
  const colors={...base.colors!,brand:{...base.colors!.brand,400:accent,500:accent,600:accent}};
  if(skin==="oled")Object.assign(colors,{background:{1000:"#000000",900:"#000000",800:"#101012",700:"#18181A",600:"#303034"},text:"#FAFAFA","text-on-brand":"#000000","video-bg":"#000000"});
  return {...base,colors};
}

/**
 * The few places the tokens can't reach, as CSS added inside the UI Kit's
 * shadow roots (see shadow-patch.ts), keyed by the component that holds them.
 * Each exists because ink is both our brand colour and our text colour,
 * which RealtimeKit's own themes never are.
 */
const TOUCH_TEXT = "@media (pointer: coarse){input,textarea{font-size:16px!important}}";

export const STAGE_PATCHES: Record<string, string> = {
  // The selected tab's count badge writes the text colour on the brand colour: ink on ink.
  "rtk-sidebar-ui": ".tab-participant-count-badge.selected-tab{color:rgb(var(--rtk-colors-text-on-brand-1000))}" +
    "@media(max-width:639px){:host{width:100%!important;max-width:none!important;min-width:0;position:relative!important;inset:auto!important}.main-header{height:48px!important}.close{left:12px}.mobile-tabs{display:none!important}}",
  "rtk-sidebar": "@media(max-width:639px){:host,:host([view=sidebar]),:host([view=full-screen]),:host(.floating){width:100%!important;max-width:none!important;min-width:0;margin:0!important;border:0!important;border-radius:0!important;box-shadow:none!important;position:relative!important;inset:auto!important}.pinned-state{display:none!important}}",
  "rtk-chat": "@media(max-width:639px){:host,.chat-container,.chat{width:100%;min-width:0;max-width:none}.chat{overflow:hidden}rtk-chat-composer-view{margin:8px 12px 4px}}",
  // The "people waiting" count sits on the brand colour in the text colour (ink on ink) and over the
  // icon. Make it a small red count in the corner, as notification counts are everywhere else.
  "rtk-participants-toggle":
    ".waiting-participants-count{top:2px;right:2px;transform:none;height:16px;min-width:16px;padding:0 4px;font-size:10px;font-weight:600;background-color:rgb(var(--rtk-colors-danger));color:#fff}",
  // Avatars are the brand colour, which disappears on the dark video tile.
  // Use the green room's avatar from MeetingComposer: amber initials on a faint amber disc.
  // The grid slots the avatar into the tile, so ::slotted reaches it; the self preview renders it inside.
  "rtk-tooltip": "@media(hover:none) and (pointer:coarse){#tooltip{display:none!important}}",
  "rtk-participant-tile": ":host(.sv-fit-camera) video{object-fit:cover!important}:host(.sv-camera-contain) video{object-fit:contain!important}::slotted(rtk-avatar),rtk-avatar{background-color:color-mix(in srgb,var(--sv-stage-accent,#e0a145) 15%,transparent);color:var(--sv-stage-accent,#e0a145)}",
  // Phones: no device caret beside mic and camera (each button drops from 68 px to 40 px, so the
  // dock fits); choosing a microphone or camera is in Settings, under More. As Meet does on phones.
  "rtk-controlbar-button": ":host([variant=horizontal]){width:100%;height:44px;min-height:44px;background:transparent!important;border-radius:12px}:host([variant=horizontal]) button{padding:0 12px;gap:10px;font-weight:500;background:transparent!important}:host([variant=horizontal]) .label{font-size:14px;font-weight:500}:host([variant=horizontal]) #icon{width:20px;height:20px}:host([variant=horizontal].active) button{color:var(--sv-stage-accent,#e0a145)!important}:host([variant=horizontal]) button:active{background:var(--sv-stage-control,#23211d)!important}",
  "rtk-mic-toggle": "@media (max-width: 639px){rtk-menu{display:none}}",
  "rtk-camera-toggle": "@media (max-width: 639px){rtk-menu{display:none}}",
  // The sharer's own view is a small preview over "Your screen is being shared" and three big
  // buttons (Stop, Share Different Screen, Minimize Preview). As in Meet, the preview fills the
  // stage instead, and those controls live in the slim bar at the top and the zoom pill at the
  // bottom (Presenting.tsx). "No one is viewing your screen" goes too: it counts only people with
  // your share in front of them, so a share waiting in the stack (Stage.tsx) reads as ignored.
  "rtk-screenshare-view":
    "#self-message,.validation-status,.validation-border{display:none}" +
    ":host(.isSelf) #video-container,:host(.isSelf) #video-container.expand,:host([size].isSelf) #video-container{position:absolute!important;inset:0!important;display:block!important;width:100%!important;max-width:none!important;height:100%!important;border-radius:0!important}",
  // iPhone Safari zooms the whole page into any text box under 16 px when it's tapped, and stays
  // zoomed after the keyboard closes. The kit's are 13 to 14 px (chat, people search, new poll):
  // 16 px on touch screens.
  "rtk-text-composer-view": TOUCH_TEXT,
  "rtk-participants": TOUCH_TEXT,
  "rtk-poll-form": TOUCH_TEXT,
  // Full names (see fullName below) end in an ellipsis when the tile is too narrow, not at 13 letters.
  "rtk-name-tag": ":host{max-width:100%;min-width:0}:host(:not([variant=text])){background:rgba(0,0,0,.65)!important;color:#fff!important;border-radius:999px}.name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
};

/**
 * The kit cuts every name to 13 characters (8 on small tiles) whatever the tile's width, so
 * "Sample Guest 2" and "Sample Guest 3" both read "Sample Guest ...". The tag keeps the full name in
 * its title attribute: write it back into the text, keeping the kit's "(You)" or "Screen - " around it.
 * Only the text node's data changes, so the kit's own later renders still land and are fixed again.
 */
export function fullName(tag: Element) {
  const sr = tag.shadowRoot;
  if (!sr) return;
  const fix = () => {
    const full = tag.getAttribute("title");
    const node = sr.querySelector(".name")?.firstChild;
    if (!full || !(node instanceof Text) || node.data.includes(full)) return;
    const t = node.data;
    const you = full.endsWith(")") ? "" : (/ \([^()]+\)$/.exec(t)?.[0] ?? "");
    const dash = t.indexOf(" - ");
    const pre = dash > -1 && !full.includes(" - ") ? t.slice(0, dash + 3) : "";
    node.data = pre + full + you;
  };
  fix();
  const watch = new MutationObserver(fix);
  watch.observe(sr, { childList: true, subtree: true, characterData: true });
  watch.observe(tag, { attributes: true, attributeFilter: ["title"] });
  return () => watch.disconnect();
}
