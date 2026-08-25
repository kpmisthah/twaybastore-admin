import React, { useEffect, useState, useMemo } from "react";
import axios from "axios";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  PieChart,
  Pie,
} from "recharts";
import {
  FiBox,
  FiShoppingBag,
  FiUsers,
  FiTrendingUp,
  FiDollarSign,
  FiActivity,
  FiHome,
  FiTruck,
  FiGlobe,
  FiAward
} from "react-icons/fi";

import BASE_URL from "../api/configadmin.js";
import Modal from "../components/Modal";

const COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899"];

const DashboardHome = () => {
  const [stats, setStats] = useState({
    totalOrders: 0,
    totalUsers: 0,
    totalRevenue: 0,
    avgOrderValue: 0,
    categoryCounts: [],
    recentOrders: [],
    salesData: [],
    revenueData: [],
    todayRevenue: { total: 0, website: 0, shop: 0, wolt: 0 },
    totalWebsiteRevenue: 0,
    totalShopRevenue: 0,
    totalWoltRevenue: 0,
    allOrders: [],
    allUsers: [],
    topWeeklyProducts: [],
    topMonthlyProducts: [],
  });
  const [loading, setLoading] = useState(true);
  const [historyModal, setHistoryModal] = useState({ isOpen: false, title: "", type: "", data: [] });
  const [deleteConfirm, setDeleteConfirm] = useState({ isOpen: false, orderId: null });

  const getMaltaDate = (dateObj = new Date()) => {
    const formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Malta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
    const parts = formatter.formatToParts(dateObj);
    const p = {};
    parts.forEach((part) => (p[part.type] = part.value));

    let year = parseInt(p.year);
    let month = parseInt(p.month);
    let day = parseInt(p.day);
    let hour = parseInt(p.hour);

    // If hour >= 19 (7 PM), it counts for TOMORROW.
    if (hour >= 19) {
      const tempDate = new Date(Date.UTC(year, month - 1, day));
      tempDate.setUTCDate(tempDate.getUTCDate() + 1);
      year = tempDate.getUTCFullYear();
      month = tempDate.getUTCMonth() + 1;
      day = tempDate.getUTCDate();
    }

    const pad = (n) => String(n).padStart(2, "0");
    return `${year}-${pad(month)}-${pad(day)}`;
  };

  const openHistoryModal = (kpi) => {
    const { label, filterType } = kpi;
    let data = [];
    if (filterType === "Users") {
      data = stats.allUsers;
    } else if (filterType === "All") {
      data = stats.allOrders;
    } else if (filterType === "Website") {
      data = stats.allOrders.filter(o => !o.channel || o.channel.toLowerCase() === "website");
    } else if (filterType === "Shop") {
      data = stats.allOrders.filter(o => o.channel?.toLowerCase() === "shop");
    } else if (filterType === "Wolt") {
      data = stats.allOrders.filter(o => o.channel?.toLowerCase() === "wolt");
    } else if (filterType && filterType.startsWith("Today_")) {
      const todayStr = getMaltaDate();
      const todayOrders = stats.allOrders.filter(o => {
        if (!o.createdAt) return false;
        // In the backend, daily revenue might be grouped by the date the order was created
        // We use the same Malta date logic on the order's createdAt to check if it matches todayStr
        const orderDateStr = getMaltaDate(new Date(o.createdAt));
        return orderDateStr === todayStr;
      });
      if (filterType === "Today_All") {
        data = todayOrders;
      } else if (filterType === "Today_Website") {
        data = todayOrders.filter(o => !o.channel || o.channel.toLowerCase() === "website");
      } else if (filterType === "Today_Shop") {
        data = todayOrders.filter(o => o.channel?.toLowerCase() === "shop");
      } else if (filterType === "Today_Wolt") {
        data = todayOrders.filter(o => o.channel?.toLowerCase() === "wolt");
      }
    } else if (filterType === "TopProducts") {
      setHistoryModal({
        isOpen: true,
        title: label,
        type: filterType,
        data: {
          weekly: stats.topWeeklyProducts,
          monthly: stats.topMonthlyProducts,
        }
      });
      return;
    } else {
      // Default fallback
      data = stats.allOrders;
    }

    // Sort in descending order based on createdAt date (newest first)
    const sortedData = [...data].sort((a, b) => {
      const dateA = new Date(a.createdAt || 0);
      const dateB = new Date(b.createdAt || 0);
      return dateB - dateA;
    });

    setHistoryModal({ isOpen: true, title: label, type: filterType, data: sortedData });
  };

  const fetchDashboardData = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem("token");
      const headers = { Authorization: `Bearer ${token}` };

        const [ordersRes, usersRes, productsRes, revenueRes] = await Promise.all([
          axios.get(`${BASE_URL}/orders/admin/orders`, { headers }),
          axios.get(`${BASE_URL}/users`, { headers }),
          axios.get(`${BASE_URL}/products?limit=1000`, { headers }),
          axios.get(`${BASE_URL}/analytics/revenue`, { headers }),
        ]);

        const orders = Array.isArray(ordersRes.data) ? ordersRes.data : [];
        const users = Array.isArray(usersRes.data) ? usersRes.data : [];
        const productsData = productsRes.data.products || productsRes.data;
        const products = Array.isArray(productsData) ? productsData : [];

        // Calculate Revenue
        let totalWebsiteRevenue = 0;
        let totalShopRevenue = 0;
        let totalWoltRevenue = 0;

        const revenue = orders.reduce((sum, o) => {
          const amount = o.total || 0;
          const ch = o.channel?.toLowerCase() || "website";
          if (ch === "shop") totalShopRevenue += amount;
          else if (ch === "wolt") totalWoltRevenue += amount;
          else totalWebsiteRevenue += amount;
          return sum + amount;
        }, 0);

        const avgValue = orders.length > 0 ? revenue / orders.length : 0;

        // Process Category Data
        const counts = {};
        products.forEach((p) => {
          const cat = p.category?.trim() || "Uncategorized";
          counts[cat] = (counts[cat] || 0) + 1;
        });
        const categoryData = Object.entries(counts).map(([name, value]) => ({
          name,
          value,
        }));

        // Process Sales Data (Last 30 days)
        const last30Days = {};
        for (let i = 29; i >= 0; i--) {
          const d = new Date();
          d.setDate(d.getDate() - i);
          const dateStr = d.toISOString().split("T")[0];
          last30Days[dateStr] = 0;
        }

        orders.forEach((o) => {
          if (!o.createdAt) return;
          try {
            const dateStr = new Date(o.createdAt).toISOString().split("T")[0];
            if (last30Days[dateStr] !== undefined) {
              last30Days[dateStr] += Number(o.total) || 0;
            }
          } catch (err) {
            console.error("Invalid date in order:", o._id);
          }
        });

        const salesTimeline = Object.entries(last30Days).map(([date, amount]) => ({
          date: new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
          amount: Number(amount.toFixed(2)),
        }));

        // Process Revenue Data
        const revData = Array.isArray(revenueRes.data) ? revenueRes.data : [];
        const sortedRevData = [...revData].reverse(); // oldest first for charts

        const chartData = sortedRevData.map(r => ({
          date: r.date,
          Website: r.channels.website || 0,
          Shop: r.channels.shop || 0,
          Wolt: r.channels.wolt || 0,
          total: r.total || 0
        }));

        // Get Today's Revenue (using Malta timezone string YYYY-MM-DD)
        const todayDateStr = getMaltaDate();
        let todayRevenue = { total: 0, website: 0, shop: 0, wolt: 0 };

        const todayRecord = revData.find(r => r.date === todayDateStr);
        if (todayRecord) {
          todayRevenue = {
            total: todayRecord.total || 0,
            website: todayRecord.channels.website || 0,
            shop: todayRecord.channels.shop || 0,
            wolt: todayRecord.channels.wolt || 0
          };
        }

        // Calculate Top Products
        const now = new Date();
        const startOfWeek = new Date(now);
        startOfWeek.setDate(now.getDate() - now.getDay());
        startOfWeek.setHours(0,0,0,0);
        
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
        startOfMonth.setHours(0,0,0,0);

        const weeklyProductsMap = {};
        const monthlyProductsMap = {};

        orders.forEach(order => {
          if (!order.createdAt || order.status === "Cancelled") return;
          const orderDate = new Date(order.createdAt);
          const isThisWeek = orderDate >= startOfWeek;
          const isThisMonth = orderDate >= startOfMonth;

          if (order.items && Array.isArray(order.items)) {
            order.items.forEach(item => {
              if (!item.name) return;
              const key = `${item.product}_${item.color}_${item.dimensions}`;
              if (isThisWeek) {
                if (!weeklyProductsMap[key]) weeklyProductsMap[key] = { ...item, totalQty: 0 };
                weeklyProductsMap[key].totalQty += item.qty;
              }
              if (isThisMonth) {
                if (!monthlyProductsMap[key]) monthlyProductsMap[key] = { ...item, totalQty: 0 };
                monthlyProductsMap[key].totalQty += item.qty;
              }
            });
          }
        });

        const topWeeklyProducts = Object.values(weeklyProductsMap).sort((a,b) => b.totalQty - a.totalQty).slice(0, 10);
        const topMonthlyProducts = Object.values(monthlyProductsMap).sort((a,b) => b.totalQty - a.totalQty).slice(0, 10);

        setStats({
          totalOrders: orders.length,
          totalUsers: users.length,
          totalRevenue: revenue,
          avgOrderValue: avgValue,
          categoryCounts: categoryData,
          recentOrders: orders.length > 5 ? orders.slice(0, 5) : orders,
          salesData: salesTimeline,
          revenueData: chartData,
          todayRevenue: todayRevenue,
          totalWebsiteRevenue,
          totalShopRevenue,
          totalWoltRevenue,
          allOrders: orders,
          allUsers: users,
          topWeeklyProducts,
          topMonthlyProducts,
        });
    } catch (e) {
      console.error("Dashboard data fetch error:", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const requestDelete = (e, orderId) => {
    e.stopPropagation();
    setDeleteConfirm({ isOpen: true, orderId });
  };

  const confirmDeleteOrder = async () => {
    const orderId = deleteConfirm.orderId;
    if (!orderId) return;
    
    setDeleteConfirm({ isOpen: false, orderId: null });
    
    try {
      const token = localStorage.getItem("token");
      await axios.delete(`${BASE_URL}/orders/admin/${orderId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      // Update local state by refetching
      await fetchDashboardData();
      
      // Remove from modal data instantly
      setHistoryModal(prev => ({
        ...prev,
        data: Array.isArray(prev.data) ? prev.data.filter(item => item._id !== orderId) : prev.data
      }));
      
    } catch (err) {
      console.error("Delete order error:", err);
      alert("Failed to delete order");
    }
  };

  const kpis = [
    {
      label: "Total Revenue",
      value: `€${stats.totalRevenue.toLocaleString()}`,
      icon: <FiDollarSign className="w-6 h-6" />,
      color: "bg-blue-500",
      trend: "+12.5%",
      filterType: "All"
    },
    {
      label: "Total Orders",
      value: stats.totalOrders,
      icon: <FiShoppingBag className="w-6 h-6" />,
      color: "bg-emerald-500",
      trend: "+5.2%",
      filterType: "All"
    },
    {
      label: "Total Users",
      value: stats.totalUsers,
      icon: <FiUsers className="w-6 h-6" />,
      color: "bg-orange-500",
      trend: "+8.1%",
      filterType: "Users"
    },
    {
      label: "Avg Order Value",
      value: `€${stats.avgOrderValue.toFixed(2)}`,
      icon: <FiTrendingUp className="w-6 h-6" />,
      color: "bg-purple-500",
      trend: "Stable",
      filterType: "All"
    },
    {
      label: "Total Website Revenue",
      value: `€${(stats.totalWebsiteRevenue || 0).toLocaleString()}`,
      icon: <FiGlobe className="w-6 h-6" />,
      color: "bg-indigo-500",
      trend: "Online",
      filterType: "Website"
    },
    {
      label: "Total Shop Revenue",
      value: `€${(stats.totalShopRevenue || 0).toLocaleString()}`,
      icon: <FiHome className="w-6 h-6" />,
      color: "bg-amber-500",
      trend: "Physical",
      filterType: "Shop"
    },
    {
      label: "Total Wolt Revenue",
      value: `€${(stats.totalWoltRevenue || 0).toLocaleString()}`,
      icon: <FiTruck className="w-6 h-6" />,
      color: "bg-cyan-500",
      trend: "Delivery",
      filterType: "Wolt"
    },
    {
      label: "Top Products",
      value: stats.topMonthlyProducts.length > 0 ? (stats.topMonthlyProducts[0].name.length > 15 ? stats.topMonthlyProducts[0].name.slice(0, 15) + "..." : stats.topMonthlyProducts[0].name) : "No Sales Yet",
      icon: <FiAward className="w-6 h-6" />,
      color: "bg-pink-500",
      trend: "Weekly & Monthly",
      filterType: "TopProducts"
    }
  ];

  const multiChannelKpis = [
    {
      label: "Today's Total",
      value: `€${stats.todayRevenue.total.toLocaleString()}`,
      icon: <FiDollarSign className="w-6 h-6" />,
      color: "bg-blue-600",
      trend: "All Channels",
      filterType: "Today_All"
    },
    {
      label: "Today's Website",
      value: `€${stats.todayRevenue.website.toLocaleString()}`,
      icon: <FiGlobe className="w-6 h-6" />,
      color: "bg-indigo-500",
      trend: "Online",
      filterType: "Today_Website"
    },
    {
      label: "Today's Shop",
      value: `€${stats.todayRevenue.shop.toLocaleString()}`,
      icon: <FiHome className="w-6 h-6" />,
      color: "bg-amber-500",
      trend: "Physical",
      filterType: "Today_Shop"
    },
    {
      label: "Today's Wolt",
      value: `€${stats.todayRevenue.wolt.toLocaleString()}`,
      icon: <FiTruck className="w-6 h-6" />,
      color: "bg-sky-500",
      trend: "Delivery",
      filterType: "Today_Wolt"
    },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-gray-500 font-medium tracking-wide">Synthesizing Analytics...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-8 animate-in fade-in duration-700">
      <header>
        <h1 className="text-2xl font-bold text-gray-900">Dashboard Overview</h1>
        <p className="text-gray-500 text-sm">Welcome back! Here's what's happening with your store today.</p>
      </header>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {kpis.map((kpi, i) => (
          <div
            key={i}
            onClick={() => openHistoryModal(kpi)}
            className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden group cursor-pointer"
          >
            <div className="flex items-center justify-between mb-4">
              <div className={`${kpi.color} p-3 rounded-xl text-white shadow-lg shadow-${kpi.color.split('-')[1]}-200`}>
                {kpi.icon}
              </div>
              <span className={`text-xs font-bold px-2 py-1 rounded-full ${kpi.trend.startsWith('+') ? 'bg-green-100 text-green-600' : 'bg-gray-100 text-gray-600'}`}>
                {kpi.trend}
              </span>
            </div>
            <div>
              <p className="text-sm font-medium text-gray-500 mb-1">{kpi.label}</p>
              <h3 className="text-2xl font-bold text-gray-900">{kpi.value}</h3>
            </div>
            {/* Subtle background flair */}
            <div className={`absolute -right-4 -bottom-4 w-24 h-24 rounded-full opacity-[0.03] group-hover:scale-110 transition-transform ${kpi.color}`}></div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Sales Chart */}
        <div className="lg:col-span-2 bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between mb-8">
            <div>
              <h3 className="text-lg font-bold text-gray-900">Revenue Over Time</h3>
              <p className="text-xs text-gray-500 italic">Daily performance tracking for the last 30 days</p>
            </div>
            <FiActivity className="text-gray-300 w-5 h-5" />
          </div>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.salesData}>
                <defs>
                  <linearGradient id="colorAmount" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.15} />
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis
                  dataKey="date"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  minTickGap={30}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  tickFormatter={(val) => `€${val}`}
                />
                <Tooltip
                  contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                  formatter={(val) => [`€${val.toLocaleString()}`, "Revenue"]}
                />
                <Area
                  type="monotone"
                  dataKey="amount"
                  stroke="#3b82f6"
                  strokeWidth={3}
                  fillOpacity={1}
                  fill="url(#colorAmount)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Category Breakdown */}
        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between mb-8">
            <h3 className="text-lg font-bold text-gray-900">Inventory Mix</h3>
            <FiBox className="text-gray-300 w-5 h-5" />
          </div>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={stats.categoryCounts}
                  innerRadius={60}
                  outerRadius={80}
                  paddingAngle={5}
                  dataKey="value"
                >
                  {stats.categoryCounts.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="space-y-2 mt-4 overflow-y-auto max-h-[100px] pr-2">
            {stats.categoryCounts.slice(0, 5).map((cat, i) => (
              <div key={i} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-gray-600 font-medium">
                  <div className="w-2 h-2 rounded-full" style={{ backgroundColor: COLORS[i % COLORS.length] }}></div>
                  {cat.name}
                </div>
                <span className="font-bold text-gray-900">{cat.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Multi-Channel Dashboard Section */}
      <div className="mt-12 pt-12 border-t border-gray-200">
        <header className="mb-8">
          <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-3">
            <FiActivity className="text-indigo-600" /> Multi-Channel Revenue
          </h2>
          <p className="text-gray-500 text-sm mt-1">Track sales across your Website, Shop POS, and Wolt based on Malta timezone dates.</p>
        </header>

        {/* Today's Multi-Channel Summary Card */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 md:p-8 mb-8">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8">
            <div>
              <h3 className="text-xl font-bold text-gray-900">Today's Revenue Flow</h3>
              <p className="text-sm text-gray-500 mt-1">Live breakdown of today's sales across all channels.</p>
            </div>
            <div
              onClick={() => openHistoryModal(multiChannelKpis[0])}
              className="mt-4 md:mt-0 text-left md:text-right bg-blue-50/50 p-4 rounded-xl border border-blue-100/50 cursor-pointer hover:bg-blue-100/50 transition-colors"
            >
              <p className="text-sm font-medium text-blue-600 uppercase tracking-wider mb-1">Total Today</p>
              <h3 className="text-3xl font-extrabold text-blue-900">€{stats.todayRevenue.total.toLocaleString()}</h3>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div
              onClick={() => openHistoryModal(multiChannelKpis[1])}
              className="bg-indigo-50/50 rounded-xl p-5 flex items-center border border-indigo-100/50 hover:bg-indigo-50 transition-colors cursor-pointer"
            >
              <div className="p-4 bg-indigo-500 rounded-xl text-white mr-5 shadow-sm shadow-indigo-200">
                <FiGlobe className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm text-indigo-600 font-bold uppercase tracking-wider mb-1">Website Sales</p>
                <p className="text-2xl font-black text-gray-900">€{stats.todayRevenue.website.toLocaleString()}</p>
              </div>
            </div>

            <div
              onClick={() => openHistoryModal(multiChannelKpis[2])}
              className="bg-amber-50/50 rounded-xl p-5 flex items-center border border-amber-100/50 hover:bg-amber-50 transition-colors cursor-pointer"
            >
              <div className="p-4 bg-amber-500 rounded-xl text-white mr-5 shadow-sm shadow-amber-200">
                <FiHome className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm text-amber-600 font-bold uppercase tracking-wider mb-1">Shop POS</p>
                <p className="text-2xl font-black text-gray-900">€{stats.todayRevenue.shop.toLocaleString()}</p>
              </div>
            </div>

            <div
              onClick={() => openHistoryModal(multiChannelKpis[3])}
              className="bg-cyan-50/50 rounded-xl p-5 flex items-center border border-cyan-100/50 hover:bg-cyan-50 transition-colors cursor-pointer"
            >
              <div className="p-4 bg-cyan-500 rounded-xl text-white mr-5 shadow-sm shadow-cyan-200">
                <FiTruck className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm text-cyan-600 font-bold uppercase tracking-wider mb-1">Wolt Delivery</p>
                <p className="text-2xl font-black text-gray-900">€{stats.todayRevenue.wolt.toLocaleString()}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Stacked Chart */}
        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between mb-8">
            <div>
              <h3 className="text-lg font-bold text-gray-900">Revenue Breakdown</h3>
              <p className="text-xs text-gray-500 italic">Daily channel split (Last 30 business dates)</p>
            </div>
          </div>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.revenueData}>
                <defs>
                  <linearGradient id="colorWebsite" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="colorShop" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="colorWolt" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis
                  dataKey="date"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  minTickGap={20}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  tickFormatter={(val) => `€${val}`}
                />
                <Tooltip
                  contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                />
                <Area type="monotone" dataKey="Website" stackId="1" stroke="#6366f1" strokeWidth={2} fill="url(#colorWebsite)" />
                <Area type="monotone" dataKey="Shop" stackId="1" stroke="#f59e0b" strokeWidth={2} fill="url(#colorShop)" />
                <Area type="monotone" dataKey="Wolt" stackId="1" stroke="#0ea5e9" strokeWidth={2} fill="url(#colorWolt)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Orders */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-50 flex items-center justify-between">
          <h3 className="text-lg font-bold text-gray-900">Recent Orders</h3>
          <button
            onClick={() => window.location.href = '/admin/orders'}
            className="text-blue-600 text-xs font-bold hover:underline"
          >
            View all
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-gray-50 text-gray-500 uppercase text-xs">
              <tr>
                <th className="px-6 py-3 font-semibold">Order ID</th>
                <th className="px-6 py-3 font-semibold">Customer</th>
                <th className="px-6 py-3 font-semibold">Total</th>
                <th className="px-6 py-3 font-semibold">Status</th>
                <th className="px-6 py-3 font-semibold">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {stats.recentOrders.map((order) => (
                <tr key={order._id} className="hover:bg-gray-50/50 transition-colors">
                  <td className="px-6 py-4 font-medium text-blue-600">#{order._id.slice(-6)}</td>
                  <td className="px-6 py-4 text-gray-900">{order.shipping?.name || "Guest"}</td>
                  <td className="px-6 py-4 font-bold text-gray-900">
                    €{(Number(order.total) || 0).toFixed(2)}
                  </td>
                  <td className="px-6 py-4">
                    <span className={`px-2 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${order.status === 'Delivered' ? 'bg-green-100 text-green-700' :
                      order.status === 'Cancelled' ? 'bg-red-100 text-red-700' :
                        'bg-blue-100 text-blue-700'
                      }`}>
                      {order.status}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-gray-500 text-xs">{new Date(order.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* History Modal */}
      <Modal
        isOpen={historyModal.isOpen}
        onClose={() => setHistoryModal({ ...historyModal, isOpen: false })}
        title={
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-50 text-blue-600 rounded-lg">
              <FiActivity className="w-5 h-5" />
            </div>
            <span className="font-extrabold text-gray-900 tracking-tight">{historyModal.title} History</span>
          </div>
        }
        maxWidth="max-w-6xl"
      >
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden mb-2">
          <div className="overflow-x-auto max-h-[65vh] custom-scrollbar p-4">
            {historyModal.type === "TopProducts" ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div>
                  <h4 className="text-lg font-bold text-gray-900 mb-4 border-b pb-2">This Week's Top Sellers</h4>
                  {historyModal.data.weekly.length > 0 ? (
                    <table className="w-full text-sm text-left">
                      <thead className="bg-gray-50/95 text-gray-500 uppercase text-[10px]">
                        <tr>
                          <th className="px-4 py-2 font-bold tracking-wider">Product</th>
                          <th className="px-4 py-2 font-bold tracking-wider">Variant</th>
                          <th className="px-4 py-2 font-bold tracking-wider text-right">Sold</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {historyModal.data.weekly.map((item, idx) => (
                          <tr key={idx} className="hover:bg-blue-50/30 transition-colors group">
                            <td className="px-4 py-3 flex items-center gap-3">
                              {item.image ? (
                                <img src={item.image} alt={item.name} className="w-10 h-10 rounded-md object-cover border border-gray-200" />
                              ) : (
                                <div className="w-10 h-10 rounded-md bg-gray-100 flex items-center justify-center border border-gray-200"><FiBox className="text-gray-400" /></div>
                              )}
                              <span className="font-medium text-gray-900 truncate max-w-[150px]" title={item.name}>{item.name}</span>
                            </td>
                            <td className="px-4 py-3 text-gray-600 text-xs">
                              {item.color || item.dimensions ? (
                                <div className="flex flex-col gap-0.5">
                                  {item.color && <span><span className="text-gray-400">Color:</span> {item.color}</span>}
                                  {item.dimensions && <span><span className="text-gray-400">Size:</span> {item.dimensions}</span>}
                                </div>
                              ) : (
                                <span className="text-gray-400 italic">Default</span>
                              )}
                            </td>
                            <td className="px-4 py-3 font-extrabold text-blue-600 text-right">{item.totalQty}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <div className="py-8 text-center text-gray-500">No sales this week.</div>
                  )}
                </div>
                
                <div>
                  <h4 className="text-lg font-bold text-gray-900 mb-4 border-b pb-2">This Month's Top Sellers</h4>
                  {historyModal.data.monthly.length > 0 ? (
                    <table className="w-full text-sm text-left">
                      <thead className="bg-gray-50/95 text-gray-500 uppercase text-[10px]">
                        <tr>
                          <th className="px-4 py-2 font-bold tracking-wider">Product</th>
                          <th className="px-4 py-2 font-bold tracking-wider">Variant</th>
                          <th className="px-4 py-2 font-bold tracking-wider text-right">Sold</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {historyModal.data.monthly.map((item, idx) => (
                          <tr key={idx} className="hover:bg-blue-50/30 transition-colors group">
                            <td className="px-4 py-3 flex items-center gap-3">
                              {item.image ? (
                                <img src={item.image} alt={item.name} className="w-10 h-10 rounded-md object-cover border border-gray-200" />
                              ) : (
                                <div className="w-10 h-10 rounded-md bg-gray-100 flex items-center justify-center border border-gray-200"><FiBox className="text-gray-400" /></div>
                              )}
                              <span className="font-medium text-gray-900 truncate max-w-[150px]" title={item.name}>{item.name}</span>
                            </td>
                            <td className="px-4 py-3 text-gray-600 text-xs">
                              {item.color || item.dimensions ? (
                                <div className="flex flex-col gap-0.5">
                                  {item.color && <span><span className="text-gray-400">Color:</span> {item.color}</span>}
                                  {item.dimensions && <span><span className="text-gray-400">Size:</span> {item.dimensions}</span>}
                                </div>
                              ) : (
                                <span className="text-gray-400 italic">Default</span>
                              )}
                            </td>
                            <td className="px-4 py-3 font-extrabold text-blue-600 text-right">{item.totalQty}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <div className="py-8 text-center text-gray-500">No sales this month.</div>
                  )}
                </div>
              </div>
            ) : historyModal.data.length > 0 ? (
              <table className="w-full text-sm text-left">
                <thead className="bg-gray-50/95 backdrop-blur-sm text-gray-500 uppercase text-xs sticky top-0 z-10 shadow-sm">
                  <tr>
                    {historyModal.type === "Users" ? (
                      <>
                        <th className="px-6 py-4 font-bold tracking-wider">User ID</th>
                        <th className="px-6 py-4 font-bold tracking-wider">Name</th>
                        <th className="px-6 py-4 font-bold tracking-wider">Email</th>
                        <th className="px-6 py-4 font-bold tracking-wider">Role</th>
                        <th className="px-6 py-4 font-bold tracking-wider">Joined</th>
                      </>
                    ) : (
                      <>
                        <th className="px-6 py-4 font-bold tracking-wider">Order ID</th>
                        <th className="px-6 py-4 font-bold tracking-wider">Customer</th>
                        <th className="px-6 py-4 font-bold tracking-wider">Products</th>
                        <th className="px-6 py-4 font-bold tracking-wider">Channel</th>
                        <th className="px-6 py-4 font-bold tracking-wider">Total</th>
                        <th className="px-6 py-4 font-bold tracking-wider">Status</th>
                        <th className="px-6 py-4 font-bold tracking-wider">Date</th>
                        {historyModal.title !== "Total Orders" && (
                          <th className="px-6 py-4 font-bold tracking-wider text-right">Actions</th>
                        )}
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {historyModal.data.map((item) => (
                    <tr key={item._id} className="hover:bg-blue-50/30 transition-colors group">
                      {historyModal.type === "Users" ? (
                        <>
                          <td className="px-6 py-4 font-semibold text-gray-500 group-hover:text-blue-600 transition-colors">#{item._id?.slice(-6)}</td>
                          <td className="px-6 py-4 font-medium text-gray-900">{item.fullName || item.name || "N/A"}</td>
                          <td className="px-6 py-4 text-gray-600">{item.email}</td>
                          <td className="px-6 py-4">
                            <span className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${item.isAdmin ? 'bg-purple-100 text-purple-700 border border-purple-200' : 'bg-gray-100 text-gray-700 border border-gray-200'}`}>
                              {item.isAdmin ? "Admin" : "User"}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-gray-500 text-xs font-medium">
                            {item.createdAt ? new Date(item.createdAt).toLocaleDateString("en-US", { year: 'numeric', month: 'short', day: 'numeric' }) : "N/A"}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-6 py-4 font-semibold text-blue-600 group-hover:text-blue-700 transition-colors">#{item._id?.slice(-6)}</td>
                          <td className="px-6 py-4 font-medium text-gray-900">{item.shipping?.name || "Guest"}</td>
                          <td className="px-6 py-4 text-gray-600 text-xs max-w-[200px]">
                            {item.items && item.items.length > 0 ? (
                              <div className="flex flex-col gap-1">
                                {item.items.slice(0, 3).map((p, idx) => (
                                  <span key={idx} className="truncate" title={p.name}>
                                    <span className="font-bold text-gray-900">{p.qty}x</span> {p.name}
                                  </span>
                                ))}
                                {item.items.length > 3 && (
                                  <span className="text-gray-400 italic">+{item.items.length - 3} more</span>
                                )}
                              </div>
                            ) : (
                              <span className="text-gray-400 italic">N/A</span>
                            )}
                          </td>
                          <td className="px-6 py-4">
                            <span className="flex items-center gap-1.5 text-gray-600 font-medium capitalize">
                              {item.channel === 'shop' ? <FiHome className="w-4 h-4 text-amber-500" /> :
                                item.channel === 'wolt' ? <FiTruck className="w-4 h-4 text-cyan-500" /> :
                                  <FiGlobe className="w-4 h-4 text-indigo-500" />}
                              {item.channel || "Website"}
                            </span>
                          </td>
                          <td className="px-6 py-4 font-extrabold text-gray-900">
                            €{(Number(item.total) || 0).toFixed(2)}
                          </td>
                          <td className="px-6 py-4">
                            <span className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border ${item.status === 'Delivered' ? 'bg-green-50 text-green-700 border-green-200' :
                                item.status === 'Cancelled' ? 'bg-red-50 text-red-700 border-red-200' :
                                  'bg-blue-50 text-blue-700 border-blue-200'
                              }`}>
                              {item.status || "Pending"}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-gray-500 text-xs font-medium">
                            {item.createdAt ? new Date(item.createdAt).toLocaleDateString("en-US", { year: 'numeric', month: 'short', day: 'numeric' }) : "N/A"}
                          </td>
                          {historyModal.title !== "Total Orders" && (
                            <td className="px-6 py-4 text-right">
                              <button 
                                onClick={(e) => requestDelete(e, item._id)}
                                className="text-red-500 hover:text-white hover:bg-red-500 font-bold text-xs bg-red-50 px-3 py-1 rounded-full border border-red-100 transition-colors"
                              >
                                Remove
                              </button>
                            </td>
                          )}
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="py-16 flex flex-col items-center justify-center text-center">
                <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mb-4">
                  <FiActivity className="w-8 h-8 text-gray-300" />
                </div>
                <h4 className="text-gray-900 font-bold mb-1">No Data Available</h4>
                <p className="text-gray-500 text-sm">We couldn't find any historical records for this category.</p>
              </div>
            )}
          </div>
        </div>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={deleteConfirm.isOpen}
        onClose={() => setDeleteConfirm({ isOpen: false, orderId: null })}
        title={
          <div className="flex items-center gap-3">
            <div className="p-2 bg-red-50 text-red-600 rounded-lg">
              <FiActivity className="w-5 h-5" />
            </div>
            <span className="font-extrabold text-gray-900 tracking-tight">Confirm Deletion</span>
          </div>
        }
        maxWidth="max-w-md"
      >
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden mb-2 p-6">
          <p className="text-gray-600 mb-8 font-medium">
            Are you sure you want to permanently delete this order? This action will also automatically remove it from all revenue and top-seller calculations.
          </p>
          <div className="flex justify-end gap-3">
            <button
              onClick={() => setDeleteConfirm({ isOpen: false, orderId: null })}
              className="px-5 py-2.5 text-sm font-bold text-gray-700 bg-gray-100 rounded-xl hover:bg-gray-200 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={confirmDeleteOrder}
              className="px-5 py-2.5 text-sm font-bold text-white bg-red-500 rounded-xl hover:bg-red-600 transition-colors shadow-sm shadow-red-200"
            >
              Confirm Remove
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default DashboardHome;
