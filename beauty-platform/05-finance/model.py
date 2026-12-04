"""美業媒合平台 — 財務模擬模型 v2（Phase 0）

【全部為假設，不是營收預測】修改參數後執行：
    python3 model.py > model-output.md

v1 → v2 修正：
- 優惠補貼只發生在「平台新用戶的第一筆訂單」，不是每一單。
- 金流手續費預設轉嫁商家（Fresha/Booksy 皆向商家收處理費）；另提供「平台吸收」敏感度。
- 訂單拆成：平台帶來的新客訂單（marketplace）vs 商家自有回頭客透過 App 預約（免抽成或低抽成）。
- 比較三種收費模式。

v2 → v3（整合 04-gtm 研究）：
- 付費首單 CAC 上修：中位假設約 NT$1,000（04-gtm/demand-growth.md §3），保守 1,300／基準 900／樂觀 600。
- 策略改以商家共同推廣為主，付費廣告占新用戶比例下修為 40%／30%／25%。
"""

BLENDED_AOV = 1150  # 混合客單價，見 SERVICE_MIX
SERVICE_MIX = {  # 客單價(NT$)、訂單占比 —【假設】需以新竹實地價格調查校正
    "洗頭/洗吹": (400, 0.25), "剪髮": (600, 0.15), "染燙/護髮": (2800, 0.15),
    "美甲": (1200, 0.25), "美睫/眉": (1100, 0.15), "臉部保養/其他": (1500, 0.05),
}

PAYMENT_FEE = 0.028   # 信用卡/行動支付手續費（待金流業者報價）
CS_PER_ORDER = 5      # 每單客服成本（AI 輔助 + 創辦人處理）
INFRA_PER_ORDER = 1.5
INFRA_FIXED = 3000
FIRST_ORDER_PROMO = 100   # 平台新用戶首單折扣（NT$）
REFUND_LOSS = 0.003

# 三種收費模式
MODELS = {
    "A 全單抽成10%":           dict(take_new=0.10, take_return=0.10, sub_fee=0,   sub_rate=0.0),
    "B 新客首單抽成20%、回頭客免費": dict(take_new=0.20, take_return=0.0,  sub_fee=0,   sub_rate=0.0),
    "C 月費＋新客抽成12%":      dict(take_new=0.12, take_return=0.0,  sub_fee=690, sub_rate=None),
}

SCENARIOS = {
    # 活躍率、每活躍商家每月平台新客訂單、每月回頭客 App 預約、新客中屬平台新用戶比例、
    # 新用戶中付費廣告取得比例、CAC、付費訂閱滲透率（C 模式）
    "保守": dict(active=0.45, new_orders=5,  return_orders=4,  first_ever=0.70, paid=0.4, cac=1300, sub_rate=0.10),
    "基準": dict(active=0.60, new_orders=10, return_orders=12, first_ever=0.55, paid=0.3, cac=900, sub_rate=0.25),
    "樂觀": dict(active=0.70, new_orders=18, return_orders=25, first_ever=0.45, paid=0.25, cac=600, sub_rate=0.40),
}

MERCHANTS = [30, 100, 300, 1000, 5000, 10000]


def staff_cost(m):
    if m <= 100: return 0          # 創辦人兼職不支薪
    if m <= 300: return 60000
    if m <= 1000: return 250000
    if m <= 5000: return 900000
    return 1600000


def run(m, sc, md, platform_pays_fee=False):
    active = m * sc["active"]
    n_new = active * sc["new_orders"]
    n_ret = active * sc["return_orders"]
    orders = n_new + n_ret
    gmv = orders * BLENDED_AOV
    commission = n_new * BLENDED_AOV * md["take_new"] + n_ret * BLENDED_AOV * md["take_return"]
    sub_rate = sc["sub_rate"] if md["sub_rate"] is None else md["sub_rate"]
    subs = active * sub_rate * md["sub_fee"]
    first_ever = n_new * sc["first_ever"]
    promo = first_ever * FIRST_ORDER_PROMO
    ads = first_ever * sc["paid"] * sc["cac"]
    pay = gmv * PAYMENT_FEE * 0.6 if platform_pays_fee else 0
    var = promo + pay + orders * (CS_PER_ORDER + INFRA_PER_ORDER) + gmv * REFUND_LOSS
    fixed = INFRA_FIXED + staff_cost(m)
    contribution = commission + subs - var
    op = contribution - ads - fixed
    return dict(active=active, orders=orders, n_new=n_new, gmv=gmv, commission=commission,
                subs=subs, var=var, ads=ads, fixed=fixed, contribution=contribution, op=op,
                consumers_new=first_ever)


f = lambda x: f"{x:,.0f}"


def main():
    aov = sum(a * s for a, s in SERVICE_MIX.values())
    print("# 財務模擬輸出 v2（自動產生 — 全部為假設，非預測）\n")
    print(f"混合客單價（假設）NT${f(aov)}；金流費預設轉嫁商家。\n")

    print("## 1. 單筆『平台新客』訂單貢獻（基準情境，未含廣告）\n")
    print("| 服務 | 客單價 | B模式抽成20% | 首單補貼(×55%) | 客服+雲端 | 貢獻 | 若平台吸收金流費 |")
    print("|---|---|---|---|---|---|---|")
    for k, (a, _) in SERVICE_MIX.items():
        com = a * 0.20; promo = FIRST_ORDER_PROMO * 0.55; ops = CS_PER_ORDER + INFRA_PER_ORDER
        cm = com - promo - ops
        print(f"| {k} | {a} | {f(com)} | -{f(promo)} | -{ops:.1f} | **{f(cm)}** | {f(cm - a*PAYMENT_FEE)} |")
    print("\n> 洗頭 NT$400 的新客單，即使抽 20% 也只有 ~NT$80，扣掉首單補貼後僅剩 ~NT$20；"
          "若再算 CAC（NT$300），需要該消費者後續在平台產生 4–8 筆以上的新客級收入才能回本。\n")

    for sname, sc in SCENARIOS.items():
        print(f"## 2. {sname}情境\n")
        print(f"活躍率 {sc['active']:.0%}｜每活躍商家每月：平台新客 {sc['new_orders']} 單、回頭客 App 預約 "
              f"{sc['return_orders']} 單｜CAC NT${sc['cac']}｜付費廣告占新用戶 {sc['paid']:.0%}\n")
        for mname, md in MODELS.items():
            print(f"**{mname}**\n")
            print("| 合作商家 | 活躍 | 月訂單 | GMV | 抽成 | 訂閱 | 變動成本 | 廣告 | 固定(含人力) | 營業利益 |")
            print("|---|---|---|---|---|---|---|---|---|---|")
            for m in MERCHANTS:
                r = run(m, sc, md)
                print(f"| {m:,} | {f(r['active'])} | {f(r['orders'])} | {f(r['gmv'])} | {f(r['commission'])} | "
                      f"{f(r['subs'])} | {f(r['var'])} | {f(r['ads'])} | {f(r['fixed'])} | **{f(r['op'])}** |")
            print()

    print("## 3. 達到月營業利益目標所需『合作商家數』\n")
    print("| 情境 | 模式 | 10萬 | 30萬 | 100萬 | 300萬 |")
    print("|---|---|---|---|---|---|")
    for sname, sc in SCENARIOS.items():
        for mname, md in MODELS.items():
            cells = []
            for t in [1e5, 3e5, 1e6, 3e6]:
                hit = next((m for m in range(10, 80001, 10) if run(m, sc, md)["op"] >= t), None)
                cells.append(f"{hit:,}" if hit else "不可達")
            print(f"| {sname} | {mname} | " + " | ".join(cells) + " |")
    print("\n> 人力成本為階梯，跨階梯時利潤會下降。『合作商家』指註冊商家，活躍商家＝合作×活躍率。")
    print("> 參考：新竹市+竹北可觸及美業商家數量需由 01-market 研究確認；若可觸及商家 < 所需數，代表必須多城市擴張才能達標。")


if __name__ == "__main__":
    main()
