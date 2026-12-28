// Pages owns the form, limits, signed callbacks and all payment requests.
const theme = `<style id="sv-direct">
body,body .checkout-stage{background:#f8f6f1;color:#231f19;font-family:Inter,system-ui,sans-serif;--brand-cyan:#975811;--bg-subtle:#f8f6f1;--bg-card:#fff;--text-main:#211e19}
body .top-header{background:#fffcf7;border-bottom:1px solid #e6dfd4;box-shadow:none}
body .checkout-grid{gap:24px;max-width:1060px;margin-inline:auto;align-items:start}
body .summary-card,body .form-card{border:1px solid #e3dcd0;border-radius:22px;background:white;box-shadow:0 4px 14px #38230906}
body .summary-card{background:linear-gradient(147deg,#30291f,#181713);color:#fff9ed;border-color:#3d3429}
body .summary-card .purpose-title{color:#fff9ed;font:500 clamp(26px,3vw,36px)/1.14 Georgia,serif;letter-spacing:-.025em}
body .summary-card .purpose-desc,body .summary-card .amount-box-label{color:#e2d7c6}
body .summary-card .summary-tag{color:#ffda93;background:#ffffff0d;border-color:#ffffff22}
body .summary-card .amount-box{background:#ffffff08;border:1px dashed #b29b72;border-radius:15px;box-shadow:none}
body .summary-card .amt-val,body .summary-card .amt-curr{color:#ffda93;font-variant-numeric:tabular-nums}
body .form-title,body .brand-title{color:#211e19;letter-spacing:-.025em}
body .clean-input,body .chip-btn{border:1px solid #ded7cb;background:#fbfaf7;color:#25211a;border-radius:12px}
body .clean-input:focus{border-color:#ae741e;box-shadow:0 0 0 3px #ae741e21}
body .chip-btn.active,body .pay-btn{background:#211e19;border-color:#211e19;color:white;box-shadow:none}
body .pay-btn:hover{background:#483820}
@media(max-width:760px){body .checkout-grid{grid-template-columns:minmax(0,1fr);gap:14px}body .summary-card,body .form-card{padding:18px;min-width:0;position:static}body .clean-input{font-size:16px}body .chips-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>`;

export async function directPay(request:Request){
 const response=await fetch(request);
 if(request.method!=="GET"||!response.ok||!response.headers.get("content-type")?.includes("text/html"))return response;
 return new HTMLRewriter().on("head",{element(el){el.append(theme,{html:true})}})
 .on(".form-title",{element(el){el.setInnerContent("Payment details")}}).transform(response);
}
