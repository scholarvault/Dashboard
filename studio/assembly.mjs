export function assemble(files,config){
 const clean=JSON.stringify(config).replaceAll('<','\\u003c')
 return files.shell.replace('/*CONFIG*/{}',()=>clean)
 .replace('/*SITE_STYLE*/',()=>files.css)
 .replace('/*SITE_SCRIPT*/',()=>[files.intake,files.site,'function contactFields(){'+files.contact.replace(/<\/script/gi,'<\\/script')+'}',files.boot].join('\n'))
}
