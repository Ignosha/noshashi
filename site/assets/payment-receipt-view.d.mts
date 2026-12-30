export type ReceiptAmount = {currency:"XRP";drops:string}|{currency:string;issuer:string;value:string}|{mpt_issuance_id:string;value:string};
export type Receipt = {status:"DELIVERED"|"FAILED"|"AMOUNT_UNAVAILABLE";ledger_index:number;source:string;transaction_hash:string;transaction_result:string;amount_comparison:string;delivered_amount:ReceiptAmount|null;requested_amount:ReceiptAmount|null};
export function readPaymentReceipt(hash:string, fetcher?:typeof fetch):Promise<Receipt>;
export function formatReceiptAmount(amount:ReceiptAmount|null):string;
export function paymentExplanation(r:Receipt):string;
