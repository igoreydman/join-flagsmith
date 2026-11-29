export class JSONPrecisionError extends Error {
  constructor(){super('A number cannot be retained exactly at JavaScript JSON precision. Encode high-precision values as strings; negative zero is not supported.');this.name='JSONPrecisionError';this.code='numeric_precision';this.status=400;}
}
const decimal=text=>{
  const match=/^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(text);
  if(!match||(!match[2]&&!match[3]))throw new JSONPrecisionError();
  let digits=(match[2]+(match[3]??'')).replace(/^0+/,'');if(!digits)return '0';
  const trimmed=digits.replace(/0+$/,'');
  return (match[1]==='-'?'-':'')+trimmed+'e'+(Number(match[4]??0)-(match[3]?.length??0)+digits.length-trimmed.length);
};
export function parseNumberExact(input){
  const text=String(input).trim(),number=Number(text);
  if(!text||!Number.isFinite(number)||Object.is(number,-0)||decimal(text)!==decimal(JSON.stringify(number)))throw new JSONPrecisionError();
  return number;
}
export function parseJSONExact(text){
  const value=JSON.parse(text),number=/-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
  for(let index=0;index<text.length;index++){
    if(text[index]==='"'){for(index++;index<text.length;index++){if(text[index]==='\\')index++;else if(text[index]==='"')break;}continue;}
    if(text[index]==='-'||text[index]>='0'&&text[index]<='9'){number.lastIndex=index;const match=number.exec(text);parseNumberExact(match[0]);index=number.lastIndex-1;}
  }
  return value;
}
