import {useAccountScope} from '../../api';
import {lazy,Suspense} from 'react';
const WebsitePanel=lazy(()=>import('../../../../studio/WebsitePanel'));
export function StudioLaunch(props:React.ComponentProps<typeof WebsitePanel>){
 const account=useAccountScope();
 return <Suspense fallback={<p>Loading editor…</p>}><WebsitePanel key={JSON.stringify([account,props.slug])} {...props}/></Suspense>
}
