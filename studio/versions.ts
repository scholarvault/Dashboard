// Store only display settings on this device. No registration or submission data.
export type Revision={saved:number; design:Record<string,unknown>};
export function deviceVersions(key:string, next?:Revision):Promise<Revision[]>{
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open('scholarvault-website-drafts',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('versions');
  request.onerror=()=>reject(request.error);
  request.onblocked=()=>reject(Error('Storage blocked'));
  request.onsuccess=()=>{
   const db=request.result;
   const tx=db.transaction('versions',next?'readwrite':'readonly');
   const store=tx.objectStore('versions');
   const read=store.get(key);
   let versions:Revision[]=[];
   read.onsuccess=()=>{
    versions=Array.isArray(read.result)?read.result:[];
    if(next){
     versions=[next,...versions].slice(0,5);
     store.put(versions,key);
    }
   };
   tx.oncomplete=()=>{db.close();resolve(versions)};
   tx.onabort=()=>{db.close();reject(tx.error)};
  };
 });
}
