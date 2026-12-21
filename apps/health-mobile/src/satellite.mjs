// Use only licensed, HTTPS XYZ satellite imagery. The client URL is public,
// never include a private provider credential. Restrict public tokens at provider.
export function satelliteStyle(template,attribution,night=false){
 if(typeof template!=='string'||!template.startsWith('https://')||!['{z}','{x}','{y}'].every(x=>template.includes(x))||!attribution?.trim())return null;
 return {version:8,sources:{satellite:{type:'raster',tiles:[template],tileSize:256,attribution,maxzoom:19}},layers:[{id:'satellite',type:'raster',source:'satellite',paint:{'raster-brightness-max':night?.68:1,'raster-saturation':night?-.25:0}}]};
}
