// Unicode-aware features: whole words and character trigrams. No network or native dependency.
export function airFeatures(text) {
    const words=String(text).normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)||[];
    const counts=Object.create(null);
    const add=(key,value)=>{counts[key]=(counts[key]||0)+value};
    for(const word of words){
        add('w:'+word,2);
        const chars=Array.from('^'+word+'$');
        for(let n=2;n<=3;n++) for(let i=0;i+n<=chars.length;i++)add('c:'+chars.slice(i,i+n).join(''),1);
    }
    return counts;
}
export function airVector(text,idf){
    const counts=airFeatures(text),vector=Object.create(null);let norm=0,known=0,total=0;
    for(const [key,value] of Object.entries(counts)){
        total+=value*value;if(!Object.hasOwn(idf,key))continue;
        known+=value*value; const weight=(1+Math.log(value))*idf[key];
        vector[key]=weight;norm+=weight*weight;
    }
    const length=Math.sqrt(norm);
    if(length)for(const key of Object.keys(vector))vector[key]/=length;
    return {vector,coverage:total?Math.sqrt(known/total):0};
}
