export type TrustlineReceipt={account:string;source:string;ledger_index:number;coverage:"PARTIAL"|"COMPLETE_TRUSTLINES";rows_checked:number;rows_shown:number;additional_page_indicated:boolean};
export function readTrustlines(account:string,fetcher?:typeof fetch):Promise<TrustlineReceipt>;
export function coverageExplanation(r:TrustlineReceipt):string;
