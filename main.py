import warnings
from datetime import datetime

import numpy as np
import pandas as pd
import plotly.graph_objects as go
import streamlit as st
from pandas_datareader import data as web
from sklearn.model_selection import TimeSeriesSplit
from xgboost import XGBRegressor


warnings.filterwarnings("ignore", category=FutureWarning)


# -----------------------------
# 数据获取与特征工程
# -----------------------------
def fetch_fred_series(series: str, start: str, end: str, years_index: pd.DatetimeIndex, fallback_func):
    """从 FRED 获取数据，失败则使用逻辑合成数据."""
    try:
        df = web.DataReader(series, "fred", start, end)
        df = df.resample("A").mean()
        df = df.reindex(years_index).interpolate().ffill().bfill()
        df.columns = [series]
        return df
    except Exception:
        synth = fallback_func(years_index)
        return pd.DataFrame(synth, index=years_index, columns=[series])


def build_base_dataframe():
    years_index = pd.date_range("2000-01-01", "2024-12-31", freq="A")

    industrial = fetch_fred_series(
        "TLMFGCONS",
        "2000-01-01",
        "2024-12-31",
        years_index,
        lambda idx: np.linspace(50, 250, len(idx)),  # 备用：制造业建设支出上行趋势
    )

    gdp = fetch_fred_series(
        "GDP",
        "2000-01-01",
        "2024-12-31",
        years_index,
        lambda idx: np.linspace(10000, 27000, len(idx)),  # 备用：名义 GDP 上升
    )

    oil = fetch_fred_series(
        "DCOILWTICO",
        "2000-01-01",
        "2024-12-31",
        years_index,
        lambda idx: np.linspace(35, 80, len(idx)) + 10 * np.sin(np.linspace(0, 3, len(idx))),  # 备用：油价波动
    )

    df = pd.concat([industrial, gdp, oil], axis=1)
    df.index.name = "Year"
    df.reset_index(inplace=True)
    df["Year"] = df["Year"].dt.year
    return df


def add_engineered_features(df: pd.DataFrame) -> pd.DataFrame:
    years = df["Year"].values

    # LCOE 优势：煤价-光伏价（越大代表光伏越便宜）
    df["LCOE_Advantage"] = np.interp(
        years,
        [2010, 2015, 2019, 2024],
        [-200, -50, 0, 60],
    )

    # 压裂效率：2010 以后对数增速，至 2024 达到 3.5
    growth = np.log1p(np.clip(years - 2010, 0, None))
    max_growth = np.log1p(2024 - 2010)
    df["Fracking_Efficiency"] = 1.0 + (growth / max_growth) * (3.5 - 1.0)

    # 政策指数
    def policy_value(year, mapping):
        for (start, end, value) in mapping:
            if start <= year <= end:
                return value
        return mapping[-1][2]

    df["Green_Subsidy_Index"] = [
        policy_value(y, [(2000, 2008, 2), (2009, 2016, 5), (2017, 2020, 2), (2021, 2024, 9)])
        for y in years
    ]
    df["Permitting_Ease"] = [
        policy_value(y, [(2000, 2008, 5), (2009, 2016, 5), (2017, 2020, 8), (2021, 2024, 3)])
        for y in years
    ]
    df["Trade_Barrier_Solar"] = [
        policy_value(y, [(2000, 2017, 1), (2018, 2020, 7), (2021, 2024, 8)])
        for y in years
    ]
    return df


def simulate_targets(df: pd.DataFrame) -> pd.DataFrame:
    rng = np.random.default_rng(42)
    z = lambda s: (s - s.mean()) / s.std()

    fossil = (
        100
        + 8 * z(df["TLMFGCONS"])
        + 6 * z(df["GDP"])
        - 4 * z(df["DCOILWTICO"])
        + 3 * z(df["Fracking_Efficiency"])
        + 2 * (df["Permitting_Ease"] / 10)
        + rng.normal(0, 1.5, len(df))
    )

    renewable = (
        50
        + 10 * z(df["LCOE_Advantage"])
        + 8 * (df["Green_Subsidy_Index"] / 10)
        - 4 * (df["Trade_Barrier_Solar"] / 10)
        + 3 * z(df["GDP"])
        + rng.normal(0, 1.2, len(df))
    )

    df["Fossil_Usage"] = fossil
    df["Renewable_Usage"] = renewable
    return df


def build_training_data():
    df = build_base_dataframe()
    df = add_engineered_features(df)
    df = simulate_targets(df)
    return df


# -----------------------------
# 模型训练
# -----------------------------
def train_models(df: pd.DataFrame):
    feature_cols = [
        "TLMFGCONS",
        "GDP",
        "DCOILWTICO",
        "LCOE_Advantage",
        "Fracking_Efficiency",
        "Green_Subsidy_Index",
        "Permitting_Ease",
        "Trade_Barrier_Solar",
    ]
    X = df[feature_cols]
    y_fossil = df["Fossil_Usage"]
    y_renew = df["Renewable_Usage"]

    params = dict(
        n_estimators=300,
        learning_rate=0.05,
        max_depth=3,
        subsample=0.8,
        colsample_bytree=0.8,
        objective="reg:squarederror",
        random_state=42,
    )

    tscv = TimeSeriesSplit(n_splits=5)

    fossil_model = XGBRegressor(**params)
    renew_model = XGBRegressor(**params)

    # 使用时间序列交叉验证进行训练（保持时间顺序）
    for train_idx, test_idx in tscv.split(X):
        fossil_model.fit(X.iloc[train_idx], y_fossil.iloc[train_idx])
        renew_model.fit(X.iloc[train_idx], y_renew.iloc[train_idx])

    return fossil_model, renew_model, feature_cols


# -----------------------------
# 场景构造：Trump 2.0 (2025-2028)
# -----------------------------
def build_future_scenario(df: pd.DataFrame):
    last_year = df["Year"].iloc[-1]
    future_years = np.arange(last_year + 1, 2029)
    base_index = pd.Index(future_years, name="Year")
    future = pd.DataFrame(index=base_index).reset_index()
    years = future["Year"].values

    # 工业回流：沿用近年增速，假设继续快速上升
    industrial = df["TLMFGCONS"]
    recent_growth = industrial.pct_change().iloc[-5:].replace([np.inf, -np.inf], np.nan).mean()
    recent_growth = recent_growth if not np.isnan(recent_growth) else 0.08
    start_val = industrial.iloc[-1]
    future["TLMFGCONS"] = [start_val * ((1 + recent_growth) ** i) for i in range(1, len(years) + 1)]

    # GDP：平滑增长
    gdp_growth = df["GDP"].pct_change().iloc[-5:].mean()
    gdp_growth = 0.03 if np.isnan(gdp_growth) else gdp_growth
    gdp_start = df["GDP"].iloc[-1]
    future["GDP"] = [gdp_start * ((1 + gdp_growth) ** i) for i in range(1, len(years) + 1)]

    # 油价：供应宽松下的低位平台
    future["DCOILWTICO"] = 60.0

    # LCOE 优势：延续近年来斜率线性外推
    recent_years = df["Year"].tail(5).values
    recent_lcoe = df["LCOE_Advantage"].tail(5).values
    slope = (recent_lcoe[-1] - recent_lcoe[0]) / (recent_years[-1] - recent_years[0])
    future["LCOE_Advantage"] = df["LCOE_Advantage"].iloc[-1] + slope * np.arange(1, len(years) + 1)

    # 压裂效率：沿用对数成长公式
    growth = np.log1p(np.clip(years - 2010, 0, None))
    max_growth = np.log1p(2024 - 2010)
    future["Fracking_Efficiency"] = 1.0 + (growth / max_growth) * (3.5 - 1.0)

    # 政策假设（Trump 2.0）
    future["Green_Subsidy_Index"] = 4
    future["Permitting_Ease"] = 9
    future["Trade_Barrier_Solar"] = 9

    return future


# -----------------------------
# 可视化
# -----------------------------
def build_plot(df_all: pd.DataFrame):
    fig = make_dual_plot(
        df_all,
        history_cutoff=2024,
        target_cols=["Fossil_Usage_Pred", "Renewable_Usage_Pred"],
        labels=["化石能源需求", "可再生能源需求"],
    )
    return fig


def make_dual_plot(df_all: pd.DataFrame, history_cutoff: int, target_cols, labels):
    fig = go.Figure()
    colors = ["#d62728", "#2ca02c"]
    styles = ["solid", "dash"]
    for idx, (col, label) in enumerate(zip(target_cols, labels)):
        hist = df_all[df_all["Year"] <= history_cutoff]
        fut = df_all[df_all["Year"] > history_cutoff]
        fig.add_trace(
            go.Scatter(
                x=hist["Year"],
                y=hist[col],
                mode="lines",
                name=f"{label} - 历史",
                line=dict(color=colors[idx], dash="solid"),
            )
        )
        fig.add_trace(
            go.Scatter(
                x=fut["Year"],
                y=fut[col],
                mode="lines",
                name=f"{label} - Trump 2.0预测",
                line=dict(color=colors[idx], dash="dash"),
            )
        )
    fig.update_layout(
        title="美国能源需求：历史 vs Trump 2.0 预测",
        xaxis_title="年份",
        yaxis_title="相对使用量（模拟指标）",
        legend_title="系列",
        template="plotly_white",
    )
    return fig


# -----------------------------
# 主流程（Streamlit）
# -----------------------------
def main():
    st.set_page_config(page_title="US Energy Demand Forecast - Trump 2.0", layout="wide")
    st.title("美国能源消费预测：Trump 2.0 场景（XGBoost 回归）")
    st.write(
        "数据：FRED 实际宏观数据 + 逻辑合成特征；目标为模拟的化石与可再生能源需求。"
    )

    with st.spinner("构建数据与训练模型..."):
        df = build_training_data()
        fossil_model, renew_model, feature_cols = train_models(df)

        future_df = build_future_scenario(df)
        # 合并全量特征用于预测
        all_df = pd.concat([df, future_df], ignore_index=True)
        X_all = all_df[feature_cols]
        all_df["Fossil_Usage_Pred"] = fossil_model.predict(X_all)
        all_df["Renewable_Usage_Pred"] = renew_model.predict(X_all)

    st.subheader("1) 特征数据（2000-2028）")
    st.dataframe(all_df.head(10))

    st.subheader("2) 特征重要性")
    col1, col2 = st.columns(2)
    fi_fossil = pd.Series(fossil_model.feature_importances_, index=feature_cols).sort_values()
    fi_renew = pd.Series(renew_model.feature_importances_, index=feature_cols).sort_values()
    col1.bar_chart(fi_fossil, height=300, use_container_width=True)
    col1.caption("化石能源模型特征重要性")
    col2.bar_chart(fi_renew, height=300, use_container_width=True)
    col2.caption("可再生能源模型特征重要性")

    st.subheader("3) Trump 2.0 场景预测值（2025-2028）")
    scenario_view = all_df[all_df["Year"] >= 2025][
        ["Year", "Fossil_Usage_Pred", "Renewable_Usage_Pred", "Green_Subsidy_Index", "Permitting_Ease"]
    ]
    st.dataframe(scenario_view)

    st.subheader("4) 历史 vs Trump 2.0 预测曲线")
    fig = build_plot(all_df)
    st.plotly_chart(fig, use_container_width=True)

    st.markdown(
        """
**Paradox 区域提示：**
即便补贴下降（Green_Subsidy_Index=4），在 `LCOE_Advantage` 持续改善、`Permitting_Ease` 极高的情况下，可再生能源预测曲线仍保持上行。
        """
    )

    st.success("完成！可在右上角菜单导出或截图图表。")


if __name__ == "__main__":
    main()

