// Blog body length is measured before the shared template is rendered.
export const MIN_WORDS=2000,MAX_WORDS=3000;
export function countArticleWords(html){
  let text=String(html??'')
    .replace(/<!--[\s\S]*?-->/g,' ')
    .replace(/<(script|style|template|noscript|nav|footer|header|svg|h1)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ')
    .replace(/<([a-z][\w-]*)\b[^>]*(?:\bhidden\b|aria-hidden\s*=\s*["']true["']|style\s*=\s*["'][^"']*(?:display\s*:\s*none|visibility\s*:\s*hidden))[^>]*>[\s\S]*?<\/\1\s*>/gi,' ')
    .replace(/<[^>]*>/g,' ')
    .replace(/&(?:nbsp|ensp|emsp|thinsp|#160|#xA0);/gi,' ')
    .replace(/&(?:apos|#39|rsquo);/gi,"'")
    .replace(/&(?:#[0-9]+|#x[0-9a-f]+|[a-z][a-z0-9]*);/gi,' ');
  return (text.match(/[\p{L}\p{N}]+(?:['’.-][\p{L}\p{N}]+)*/gu)||[]).length;
}
export function classifyArticle({slug,publish,words,today,legacy,previous}){
 const valid=words>=MIN_WORDS&&words<=MAX_WORDS;
 if(valid)return {status:publish<=today?'ready':'scheduled-ready',publishable:publish<=today};
 if(legacy.has(slug)&&previous.has(slug))return {status:'legacy-needs-expansion',publishable:publish<=today};
 if(previous.has(slug))return {status:'published-regression',publishable:false};
 return {status:publish<=today?'due-needs-expansion':'scheduled-needs-expansion',publishable:false};
}
