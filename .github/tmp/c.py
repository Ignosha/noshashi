import asyncio, json
from mcp import Client
R="rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B"
CALLS=[("check_xrpl_issuer",{"issuer":"rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De"}),("check_stellar_issuer",{"issuer":"GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN","asset":"USDC"}),("check_xrpl_asset",{"issuer":R,"currency":"USD","size":1000}),("check_xrp_destination",{"address":R}),("check_xrpl_payment",{"hash":"B76F020222859F1CB43771F998D8B6477D8477EBB96E47BE93EF32A57600A491"}),("list_xrpl_payments",{"account":"rhTsmUJFpiju7syo8V5UbCQoaJjKWSvZju"})]
async def main():
    for mode in ("auto","legacy"):
        async with Client("http://127.0.0.1:8765/mcp",mode=mode) as c:
            print("MODE",mode,c.protocol_version,len((await c.list_tools()).tools))
            for n,a in CALLS:
                r=await c.call_tool(n,a);t=r.content[0].text;b=r.structured_content or {}
                print("CALL",n,"error" if r.is_error else "ok",len(t),b.get("verdict") or b.get("status") or (b.get("issuer_controls") or {}).get("authority_verdict") or b.get("rows_returned"),t[:160] if r.is_error else "")
asyncio.run(main())
