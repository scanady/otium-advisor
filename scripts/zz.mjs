import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] }); const p = await b.newPage(); await p.setViewport({ width: 1440, height: 900 });
await p.goto("http://127.0.0.1:5391/#/decide/freedom-date", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 6000));
await p.evaluate(() => [...document.querySelectorAll(".gd-opt__row")].find((x) => /Spend less on wants/.test(x.innerText)).click()); await new Promise((r) => setTimeout(r, 500));
await p.evaluate(() => scrollTo(0, 230)); await new Promise((r) => setTimeout(r, 300)); await p.screenshot({ path: "/tmp/dd/chosen.webp", type: "webp" }); await b.close();
