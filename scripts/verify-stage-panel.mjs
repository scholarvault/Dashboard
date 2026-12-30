// Build an isolated local browser fixture. Synthetic video only, no credentials or network.
import {build} from 'vite';
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
const id=resolve('panel-fixture.tsx');
const result=await build({configFile:false,logLevel:'error',define:{'process.env.NODE_ENV':'"production"'},
 plugins:[{name:'stage-fixture',resolveId(x){
  if(x==='@/components/hairline/toast-stack')return '\0toast';
  if(x===id)return id;
 },load(x){
  if(x==='\0toast')return 'export const toast={info:m=>window.notice=m}';
  if(x===id)return `
    import {createRoot} from 'react-dom/client';
    import {PanelVideo} from './src/app/stage/PanelVideo';
    import {useAutoFloat} from './src/app/stage/video-pip';
    const canvas=document.createElement('canvas');
    const ctx=canvas.getContext('2d');
    setInterval(()=>ctx.fillRect(0,0,200,100),100);
    const track=canvas.captureStream(10).getVideoTracks()[0];
    const peer={id:'1',videoEnabled:true,videoTrack:track};
    const meeting={self:{id:'2'},participants:{joined:{toArray:()=>[peer]}}};
    Object.defineProperty(document,'pictureInPictureEnabled',{value:true});
    HTMLVideoElement.prototype.requestPictureInPicture=function(){window.requested=true;return Promise.resolve({})};
    function App(){useAutoFloat(meeting,true);return <PanelVideo meeting={meeting}/>;}
    const root=createRoot(document.body);
    root.render(<App/>);
    Object.assign(window,{peer,track,root});
  `;
 }}],build:{write:false,lib:{entry:id,name:'TestPanel',formats:['iife']}}});
const chunk=[result].flat()[0].output.find(x=>x.type==='chunk');
writeFileSync(process.argv[2],'<body><script>'+chunk.code.replaceAll('</script','<\\/script')+'</script></body>');
