// Vercel adapter shares existing public tools function; keep the Hobby
// evaluation deployment inside its twelve-function limit. Commercial
// authorized data is required even here; otherwise return unavailable.
import { summaryResponse } from "../ledger-summary.js";
import { queryOf } from "../query.js";
export default async function handler(req,res) {
  const url=new URL("https://noshashi.app/api/ledger-summary");
  for (const [key,value] of Object.entries(queryOf(req))) {
    if (key!=="tool" && key!=="__path") url.searchParams.set(key,String(value));
  }
  const request=new Request(url,{method:req.method,headers:req.headers});
  const result=await summaryResponse(request,process.env);
  for(const [key,value] of result.headers) res.setHeader(key,value);
  return res.status(result.status).json(await result.json());
}
