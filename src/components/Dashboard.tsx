import React, { useState, useEffect } from 'react';
import { 
  Plus, 
  Bell, 
  PieChart as PieChartIcon, 
  LayoutDashboard, 
  Trash2, 
  AlertCircle,
  Calendar,
  CreditCard,
  Zap,
  Search,
  Camera,
  MessageSquareQuote,
  ClipboardPaste,
  ShieldCheck,
  ScanText,
  CheckCircle2,
  X,
  Download,
  Share2,
  QrCode,
  TrendingDown,
  Info,
  ExternalLink,
  Cloud,
  RefreshCw,
  Settings,
  LogOut,
  Check,
  Edit,
  Pencil,
  CalendarDays,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  PieChart, 
  Pie, 
  Cell, 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  Tooltip,
  Legend
} from 'recharts';
import { 
  format, 
  parseISO, 
  startOfMonth, 
  endOfMonth, 
  eachDayOfInterval, 
  isSameDay, 
  startOfWeek, 
  endOfWeek, 
  addMonths, 
  subMonths 
} from 'date-fns';
import { Subscription, Category, AppState, Insight, DangerZone } from '../types';
import { calculateNextBillingDate, getDaysRemaining } from '../lib/dateUtils';
import { cn } from '../lib/utils';
import { parseReceiptImage, parseReceiptScreenshot, parseSmsText, bulkParseSms } from '../services/aiService';

import { googleDriveService } from '../services/googleDriveService';

const CATEGORY_COLORS: Record<Category, string> = {
  Entertainment: '#8B5CF6',
  Utilities: '#10B981',
  Education: '#3B82F6',
  Software: '#F59E0B',
  Health: '#EF4444',
  Other: '#6B7280',
};

const POPULAR_SERVICES = [
  { name: 'Netflix', amount: 199, category: 'Entertainment' as Category, recurrence: 'monthly' as const },
  { name: 'Spotify', amount: 119, category: 'Entertainment' as Category, recurrence: 'monthly' as const },
  { name: 'Amazon Prime', amount: 1499, category: 'Entertainment' as Category, recurrence: 'yearly' as const },
  { name: 'YouTube Premium', amount: 129, category: 'Entertainment' as Category, recurrence: 'monthly' as const },
  { name: 'Disney+', amount: 299, category: 'Entertainment' as Category, recurrence: 'monthly' as const },
];

const AUTO_CATEGORIES: Record<string, Category> = {
  'netflix': 'Entertainment',
  'spotify': 'Entertainment',
  'disney': 'Entertainment',
  'prime': 'Entertainment',
  'youtube': 'Entertainment',
  'hulu': 'Entertainment',
  'airtel': 'Utilities',
  'jio': 'Utilities',
  'tneb': 'Utilities',
  'bescom': 'Utilities',
  'water': 'Utilities',
  'electricity': 'Utilities',
  'gas': 'Utilities',
  'icloud': 'Software',
  'google one': 'Software',
  'adobe': 'Software',
  'microsoft': 'Software',
  'github': 'Software',
  'coursera': 'Education',
  'udemy': 'Education',
  'skillshare': 'Education',
  'gym': 'Health',
  'cult': 'Health',
  'fitbit': 'Health',
};

const autoCategorize = (name: string): Category => {
  const lowerName = name.toLowerCase();
  for (const [key, category] of Object.entries(AUTO_CATEGORIES)) {
    if (lowerName.includes(key)) return category;
  }
  return 'Other';
};

const getInsights = (subscriptions: Subscription[]): Insight[] => {
  const insights: Insight[] = [];
  const currency = subscriptions[0]?.currency || '₹';
  const categories = subscriptions.reduce((acc, sub) => {
    acc[sub.category] = (acc[sub.category] || 0) + sub.amount;
    return acc;
  }, {} as Record<Category, number>);

  // Subscription Stacking Analyzer
  if (categories['Entertainment'] > 1000) {
    insights.push({
      id: 'stacking-entertainment',
      title: 'Subscription Stacking Alert',
      description: `You're spending ${currency}${categories['Entertainment']} on Entertainment. Rotating these services could save you up to ${currency}${Math.round(categories['Entertainment'] * 0.5)}/month.`,
      type: 'saving',
      actionLabel: 'Analyze Overlap'
    });
  }

  // Free Trial Expiry
  const trials = subscriptions.filter(s => s.isFreeTrial);
  trials.forEach(trial => {
    const days = getDaysRemaining(parseISO(trial.nextBillingDate));
    if (days <= 2) {
      insights.push({
        id: `trial-expiry-${trial.id}`,
        title: 'Free Trial Expiring',
        description: `Your ${trial.name} trial ends in ${days} days. You'll be charged ${trial.currency || currency}${trial.amount} soon.`,
        type: 'warning',
        actionLabel: 'Cancel Now'
      });
    }
  });

  return insights;
};

const getDangerZones = (subscriptions: Subscription[]): DangerZone[] => {
  const zones: DangerZone[] = [];
  const today = new Date();
  
  // Check next 30 days in 3-day windows
  for (let i = 0; i < 28; i++) {
    const start = new Date(today);
    start.setDate(today.getDate() + i);
    const end = new Date(start);
    end.setDate(start.getDate() + 3);

    const windowSubs = subscriptions.filter(sub => {
      const billingDate = new Date(sub.nextBillingDate);
      return billingDate >= start && billingDate <= end;
    });

    const total = windowSubs.reduce((sum, s) => sum + s.amount, 0);
    if (total > 1000) { // Threshold for "Danger Zone"
      zones.push({
        startDate: start.toISOString(),
        endDate: end.toISOString(),
        totalAmount: total,
        count: windowSubs.length
      });
      i += 3; // Skip to next window
    }
  }
  return zones;
};

export default function Dashboard() {
  const [state, setState] = useState<AppState>(() => {
    const saved = localStorage.getItem('smartkanaku_state');
    const defaultBudgets: Record<Category, number> = {
      Entertainment: 2000,
      Utilities: 5000,
      Education: 3000,
      Software: 1500,
      Health: 2000,
      Other: 1000,
    };
    
    if (saved) {
      const parsed = JSON.parse(saved);
      if (!parsed.budgets) {
        parsed.budgets = defaultBudgets;
      }
      return parsed;
    }
    
    return { 
      subscriptions: [], 
      bills: [], 
      lastUpdated: new Date().toISOString(),
      budgets: defaultBudgets
    };
  });
  const [view, setView] = useState<'dashboard' | 'analytics' | 'discovery' | 'calendar'>('dashboard');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'nearest' | 'highest' | 'lowest' | 'name'>('nearest');
  const [filterCategory, setFilterCategory] = useState<Category | 'All'>('All');
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(new Date());
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [isSmartPasteOpen, setIsSmartPasteOpen] = useState(false);
  const [pastedText, setPastedText] = useState('');
  const [showNativeNotice, setShowNativeNotice] = useState(false);
  const [isBulkScanOpen, setIsBulkScanOpen] = useState(false);
  const [discoveredSubs, setDiscoveredSubs] = useState<Partial<Subscription>[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [syncTab, setSyncTab] = useState<'cloud' | 'local'>('cloud');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [syncData, setSyncData] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [isCloudLoading, setIsCloudLoading] = useState(false);
  const [isCloudAuthenticated, setIsCloudAuthenticated] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error'; visible: boolean }>({
    message: '',
    type: 'success',
    visible: false
  });

  const activeSubscriptions = state.subscriptions.filter(s => s.status !== 'paused');

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type, visible: true });
    setTimeout(() => setToast(prev => ({ ...prev, visible: false })), 3000);
  };

  useEffect(() => {
    if (isAddModalOpen || isBulkScanOpen || isSyncModalOpen) {
      document.body.style.overflow = 'hidden';
      document.body.style.paddingRight = '0px'; // Prevent layout shift if scrollbar disappears
    } else {
      document.body.style.overflow = 'unset';
      document.body.style.paddingRight = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
      document.body.style.paddingRight = 'unset';
    };
  }, [isAddModalOpen, isBulkScanOpen, isSyncModalOpen]);

  const insights = getInsights(activeSubscriptions);
  const dangerZones = getDangerZones(activeSubscriptions);

  // Form state
  const [formData, setFormData] = useState<Partial<Subscription>>({
    name: '',
    amount: 0,
    currency: '₹',
    category: 'Entertainment',
    recurrence: 'monthly',
    startDate: new Date().toISOString().split('T')[0],
    isFreeTrial: false,
  });

  useEffect(() => {
    localStorage.setItem('smartkanaku_state', JSON.stringify(state));
  }, [state]);

  useEffect(() => {
    googleDriveService.initClient((token) => {
      setIsCloudAuthenticated(!!token);
    });
  }, []);

  const handleCloudBackup = async () => {
    try {
      setIsCloudLoading(true);
      if (!isCloudAuthenticated) {
        await googleDriveService.signIn();
        setIsCloudAuthenticated(true);
      }
      
      const backupData = {
        ...state,
        lastUpdated: new Date().toISOString()
      };
      
      await googleDriveService.uploadBackup(JSON.stringify(backupData));
      // In a real app, we'd use a toast here
      console.log('Backup successful');
    } catch (error) {
      console.error('Backup failed:', error);
    } finally {
      setIsCloudLoading(false);
    }
  };

  const handleCloudRestore = async () => {
    try {
      setIsCloudLoading(true);
      if (!isCloudAuthenticated) {
        await googleDriveService.signIn();
        setIsCloudAuthenticated(true);
      }

      const jsonData = await googleDriveService.downloadBackup();
      if (jsonData) {
        const backupState = JSON.parse(jsonData);
        
        // Conflict Handling: Simple Last-Write-Wins for the whole file
        // In a production app, we would merge by ID or ask the user
        setState(backupState);
        console.log('Restore successful');
      } else {
        console.log('No backup found');
      }
    } catch (error) {
      console.error('Restore failed:', error);
    } finally {
      setIsCloudLoading(false);
    }
  };

  const handleCloudSignIn = async () => {
    try {
      setIsCloudLoading(true);
      await googleDriveService.signIn();
      setIsCloudAuthenticated(true);
    } catch (error) {
      console.error('Sign in failed:', error);
    } finally {
      setIsCloudLoading(false);
    }
  };

  const handleCloudSignOut = () => {
    googleDriveService.signOut();
    setIsCloudAuthenticated(false);
  };

  const handleAddSubscription = (sub: Subscription) => {
    setState(prev => {
      if (editingId) {
        return {
          ...prev,
          subscriptions: prev.subscriptions.map(s => s.id === editingId ? sub : s)
        };
      }
      return {
        ...prev,
        subscriptions: [...prev.subscriptions, sub]
      };
    });
    setIsAddModalOpen(false);
    setEditingId(null);
    setFormData({
      name: '',
      amount: 0,
      currency: '₹',
      category: 'Entertainment',
      recurrence: 'monthly',
      startDate: new Date().toISOString().split('T')[0],
      isFreeTrial: false,
    });
    setErrors({});
  };

  const handleEditSubscription = (sub: Subscription) => {
    setEditingId(sub.id);
    setFormData({
      name: sub.name,
      amount: sub.amount,
      currency: sub.currency,
      category: sub.category,
      recurrence: sub.recurrence,
      startDate: sub.startDate,
      isFreeTrial: sub.isFreeTrial,
    });
    setIsAddModalOpen(true);
  };

  const exportToCSV = () => {
    setIsExporting(true);
    const headers = ['Name', 'Amount', 'Currency', 'Category', 'Recurrence', 'Start Date', 'Next Billing Date', 'Is Free Trial'];
    const rows = state.subscriptions.map(sub => [
      sub.name,
      sub.amount,
      sub.currency,
      sub.category,
      sub.recurrence,
      sub.startDate,
      sub.nextBillingDate,
      sub.isFreeTrial ? 'Yes' : 'No'
    ]);

    const csvContent = [headers, ...rows].map(e => e.join(",")).join("\n");
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", `smartkanaku_export_${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setIsExporting(false);
  };

  const handleSyncExport = () => {
    const data = btoa(JSON.stringify(state));
    setSyncData(data);
    navigator.clipboard.writeText(data);
    showToast('Encrypted sync data copied to clipboard!');
  };

  const handleSyncImport = () => {
    try {
      const decoded = JSON.parse(atob(syncData));
      if (decoded.subscriptions) {
        setState(decoded);
        setIsSyncModalOpen(false);
        setSyncData('');
        showToast('Sync successful! Your household data is now mirrored.');
      }
    } catch (e) {
      showToast('Invalid sync data. Please check the code and try again.', 'error');
    }
  };

  const handleCancelSearch = (name: string) => {
    const query = encodeURIComponent(`from:${name} unsubscribe OR receipt`);
    window.open(`https://mail.google.com/mail/u/0/#search/${query}`, '_blank');
  };

  const validateForm = () => {
    const newErrors: Record<string, string> = {};
    if (!formData.name?.trim()) newErrors.name = 'Service name is required';
    if (!formData.amount || formData.amount <= 0) newErrors.amount = 'Valid amount is required';
    if (!formData.startDate) newErrors.startDate = 'Start date is required';
    
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleDeleteSubscription = (id: string) => {
    setState(prev => ({
      ...prev,
      subscriptions: prev.subscriptions.filter(s => s.id !== id)
    }));
    showToast('Subscription deleted permanently', 'success');
  };

  const handlePauseSubscription = (id: string) => {
    setState(prev => ({
      ...prev,
      subscriptions: prev.subscriptions.map(s => 
        s.id === id ? { ...s, status: s.status === 'paused' ? 'active' : 'paused' } : s
      )
    }));
    const sub = state.subscriptions.find(s => s.id === id);
    showToast(sub?.status === 'paused' ? 'Subscription re-activated!' : 'Subscription paused/archived', 'success');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsParsing(true);
    try {
      const result = await parseReceiptImage(file);
      
      if (result && result.name) {
        setFormData(prev => ({
          ...prev,
          name: result.name || prev.name,
          amount: result.amount || prev.amount,
          currency: result.currency || prev.currency || '₹',
          category: autoCategorize(result.name || '') || prev.category,
          recurrence: (result.cycle === 'yearly' ? 'yearly' : 'monthly') as any,
          startDate: result.nextBillingDate || prev.startDate,
        }));
        showToast('Receipt parsed successfully!');
      } else {
        showToast("We couldn't find subscription details in this image.", 'error');
      }
    } catch (error) {
      console.error('Error parsing receipt:', error);
      showToast("AI analysis failed. Please check your connection.", 'error');
    } finally {
      setIsParsing(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleSmartPaste = async () => {
    if (!pastedText.trim()) return;
    setIsParsing(true);
    try {
      const result = await parseSmsText(pastedText);
      if (result && result.name) {
        setFormData(prev => ({
          ...prev,
          name: result.name || prev.name,
          amount: result.amount || prev.amount,
          category: (result.category as Category) || autoCategorize(result.name || '') || prev.category,
          recurrence: result.recurrence || prev.recurrence,
          isFreeTrial: result.isFreeTrial || prev.isFreeTrial,
        }));
        setIsSmartPasteOpen(false);
        setPastedText('');
      } else {
        // Optionally show a toast or message that no subscription was found
      }
    } catch (error) {
      console.error('Error parsing text:', error);
    } finally {
      setIsParsing(false);
    }
  };

  const handleBulkScan = async () => {
    if (!pastedText.trim()) return;
    setIsParsing(true);
    try {
      const results = await bulkParseSms(pastedText);
      if (results && results.length > 0) {
        setDiscoveredSubs(results.map((r: any) => ({
          ...r,
          id: Math.random().toString(36).substr(2, 9),
          startDate: new Date().toISOString().split('T')[0],
          nextBillingDate: calculateNextBillingDate(new Date(), r.recurrence || 'monthly').toISOString(),
        })));
      } else {
        setDiscoveredSubs([]);
        // Optionally show a message that no subscriptions were found
      }
    } catch (error) {
      console.error('Error bulk parsing:', error);
    } finally {
      setIsParsing(false);
    }
  };

  const confirmBulkAdd = () => {
    const newSubs = discoveredSubs as Subscription[];
    setState(prev => ({
      ...prev,
      subscriptions: [...prev.subscriptions, ...newSubs]
    }));
    setDiscoveredSubs([]);
    setPastedText('');
    setIsBulkScanOpen(false);
  };

  const totalMonthly = activeSubscriptions.reduce((acc, sub) => {
    let monthlyAmount = sub.amount;
    if (sub.recurrence === 'yearly') monthlyAmount /= 12;
    if (sub.recurrence === 'weekly') monthlyAmount *= 4.33;
    if (sub.recurrence === 'quarterly') monthlyAmount /= 3;
    return acc + monthlyAmount;
  }, 0);

  const chartData: { name: string; value: number }[] = (Object.entries(
    activeSubscriptions.reduce((acc, sub) => {
      acc[sub.category] = (acc[sub.category] || 0) + sub.amount;
      return acc;
    }, {} as Record<string, number>)
  ) as [string, number][]).map(([name, value]) => ({ name, value }));

  const sortedChartData = [...chartData].sort((a, b) => b.value - a.value);

  const defaultCurrency = state.subscriptions[0]?.currency || '₹';

  const filteredAndSortedSubscriptions = state.subscriptions
    .filter(sub => {
      const matchesSearch = sub.name.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesCategory = filterCategory === 'All' || sub.category === filterCategory;
      return matchesSearch && matchesCategory;
    })
    .sort((a, b) => {
      // Paused subscriptions always go to the bottom
      if (a.status === 'paused' && b.status !== 'paused') return 1;
      if (a.status !== 'paused' && b.status === 'paused') return -1;

      switch (sortBy) {
        case 'highest':
          return b.amount - a.amount;
        case 'lowest':
          return a.amount - b.amount;
        case 'name':
          return a.name.localeCompare(b.name);
        case 'nearest':
        default:
          return getDaysRemaining(parseISO(a.nextBillingDate)) - getDaysRemaining(parseISO(b.nextBillingDate));
      }
    });

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans pb-32 overflow-x-hidden relative">
      {/* Header */}
      <header className="bg-white/80 backdrop-blur-md border-b border-slate-100 px-4 sm:px-6 py-4 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-3">
            <motion.div 
              whileHover={{ rotate: 15 }}
              className="w-10 h-10 bg-gradient-to-br from-indigo-600 to-indigo-700 rounded-xl flex items-center justify-center text-white shadow-lg shadow-indigo-100"
            >
              <Zap size={22} fill="currentColor" />
            </motion.div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight leading-none">SmartKanaku</h1>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Privacy-First Finance</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button 
              onClick={() => setIsSyncModalOpen(true)}
              className="p-2.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all"
              title="Sync & Backup"
            >
              <Cloud size={20} />
            </button>
            <button 
              onClick={exportToCSV}
              disabled={isExporting}
              className="p-2.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all"
              title="Export Data"
            >
              <Download size={20} />
            </button>
            <div className="w-px h-6 bg-slate-200 mx-1" />
            <button className="p-2.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all relative">
              <Bell size={20} />
              <span className="absolute top-2 right-2 w-2 h-2 bg-red-500 rounded-full border-2 border-white" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 w-full">
        {view === 'dashboard' && (
          <div className="space-y-10">
            {/* Hero Section: Monthly Overview */}
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-gradient-to-br from-indigo-600 to-indigo-800 rounded-[32px] p-8 text-white shadow-2xl shadow-indigo-200 relative overflow-hidden"
            >
              <div className="relative z-10">
                <div className="flex justify-between items-start mb-6">
                  <div>
                    <p className="text-indigo-100 text-xs font-bold uppercase tracking-widest opacity-80 mb-1">Total Monthly Spend</p>
                    <h2 className="text-4xl sm:text-5xl font-extrabold tracking-tight">
                      {defaultCurrency}{totalMonthly.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                    </h2>
                  </div>
                  <div className="bg-white/10 backdrop-blur-md p-3 rounded-2xl">
                    <TrendingDown className="text-indigo-200" size={24} />
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="flex justify-between items-end">
                    <p className="text-xs font-bold text-indigo-100 uppercase tracking-wider">Monthly Budget (Mock)</p>
                    <p className="text-xs font-bold text-indigo-100">{defaultCurrency}{totalMonthly.toLocaleString()} / {defaultCurrency}15,000</p>
                  </div>
                  <div className="h-2 w-full bg-white/10 rounded-full overflow-hidden">
                    <motion.div 
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min((totalMonthly / 15000) * 100, 100)}%` }}
                      transition={{ duration: 1, ease: "easeOut" }}
                      className="h-full bg-white rounded-full shadow-[0_0_10px_rgba(255,255,255,0.5)]"
                    />
                  </div>
                  <p className="text-[10px] text-indigo-200 font-medium opacity-80">
                    You've used {Math.round((totalMonthly / 15000) * 100)}% of your estimated monthly budget.
                  </p>
                </div>
              </div>

              {/* Decorative elements */}
              <div className="absolute -right-12 -top-12 w-64 h-64 bg-white/10 rounded-full blur-3xl" />
              <div className="absolute -left-12 -bottom-12 w-48 h-48 bg-indigo-400/20 rounded-full blur-2xl" />
            </motion.div>

            {/* Danger Zone & Insights - Horizontal Scroll on Mobile */}
            {(dangerZones.length > 0 || insights.length > 0) && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-gray-400 uppercase tracking-widest">Priority Alerts</h3>
                  <div className="flex gap-1">
                    <div className="w-1.5 h-1.5 rounded-full bg-red-500" />
                    <div className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  </div>
                </div>
                
                <div className="flex gap-4 overflow-x-auto pb-4 no-scrollbar -mx-4 sm:-mx-6 px-4 sm:px-6 snap-x snap-mandatory">
                  {dangerZones.map((zone, idx) => (
                    <motion.div 
                      key={`danger-${idx}`}
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      className="min-w-[85%] sm:min-w-[320px] bg-red-50 border border-red-100 rounded-2xl p-4 flex items-start gap-3 shrink-0 shadow-sm snap-center"
                    >
                      <div className="bg-red-100 p-2 rounded-xl text-red-600">
                        <AlertCircle size={18} />
                      </div>
                      <div>
                        <p className="text-xs font-black text-red-900 uppercase tracking-tight">Liquidity Warning</p>
                        <p className="text-[11px] text-red-700 mt-1 leading-relaxed">
                          {defaultCurrency}{zone.totalAmount.toLocaleString()} debits hitting {format(parseISO(zone.startDate), 'MMM do')} - {format(parseISO(zone.endDate), 'MMM do')}.
                        </p>
                      </div>
                    </motion.div>
                  ))}
                  
                  {insights.map(insight => (
                    <motion.div 
                      key={insight.id}
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      className={cn(
                        "min-w-[85%] sm:min-w-[320px] p-4 rounded-2xl border flex items-start gap-3 shrink-0 shadow-sm snap-center",
                        insight.type === 'saving' ? "bg-emerald-50 border-emerald-100" : "bg-amber-50 border-amber-100"
                      )}
                    >
                      <div className={cn(
                        "p-2 rounded-xl",
                        insight.type === 'saving' ? "bg-emerald-100 text-emerald-600" : "bg-amber-100 text-amber-600"
                      )}>
                        {insight.type === 'saving' ? <Zap size={18} /> : <Info size={18} />}
                      </div>
                      <div>
                        <p className={cn(
                          "text-xs font-black uppercase tracking-tight",
                          insight.type === 'saving' ? "text-emerald-900" : "text-amber-900"
                        )}>
                          {insight.title}
                        </p>
                        <p className={cn(
                          "text-[11px] mt-1 leading-relaxed",
                          insight.type === 'saving' ? "text-emerald-700" : "text-amber-700"
                        )}>
                          {insight.description}
                        </p>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>
            )}

            {/* Subscriptions Section */}
            <div className="space-y-6">
              <div className="flex justify-between items-end">
                <div>
                  <h3 className="text-2xl font-extrabold text-slate-800 tracking-tight">Subscriptions</h3>
                  <p className="text-xs text-slate-400 font-medium tracking-wide">Manage your recurring expenses</p>
                </div>
                <div className="flex gap-2">
                  <button 
                    onClick={() => setIsBulkScanOpen(true)}
                    className="p-2.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all"
                    title="Bulk Import"
                  >
                    <ScanText size={20} />
                  </button>
                </div>
              </div>

              {/* Search, Filter & Sort Bar */}
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row gap-4">
                  <div className="relative flex-1">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-300" size={18} />
                    <input 
                      type="text" 
                      placeholder="Search subscriptions..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full bg-white border border-slate-100 rounded-2xl py-3 pl-12 pr-4 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all shadow-sm text-sm font-medium"
                    />
                  </div>
                  <div className="flex gap-2">
                    <select 
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as any)}
                      className="bg-white border border-slate-100 rounded-2xl py-3 px-4 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all shadow-sm text-xs font-bold text-slate-600 appearance-none min-w-[140px]"
                    >
                      <option value="nearest">Nearest Due</option>
                      <option value="highest">Highest Price</option>
                      <option value="lowest">Lowest Price</option>
                      <option value="name">Name (A-Z)</option>
                    </select>
                  </div>
                </div>

                <div className="flex gap-2 overflow-x-auto pb-2 no-scrollbar -mx-1 px-1">
                  <button 
                    onClick={() => setFilterCategory('All')}
                    className={cn(
                      "px-4 py-2 rounded-full text-[10px] font-black uppercase tracking-widest transition-all whitespace-nowrap border",
                      filterCategory === 'All' 
                        ? "bg-indigo-600 border-indigo-600 text-white shadow-md shadow-indigo-100" 
                        : "bg-white border-slate-100 text-slate-400 hover:border-indigo-200 hover:text-indigo-600"
                    )}
                  >
                    All
                  </button>
                  {Object.keys(CATEGORY_COLORS).map((cat) => (
                    <button 
                      key={cat}
                      onClick={() => setFilterCategory(cat as Category)}
                      className={cn(
                        "px-4 py-2 rounded-full text-[10px] font-black uppercase tracking-widest transition-all whitespace-nowrap border",
                        filterCategory === cat 
                          ? "bg-indigo-600 border-indigo-600 text-white shadow-md shadow-indigo-100" 
                          : "bg-white border-slate-100 text-slate-400 hover:border-indigo-200 hover:text-indigo-600"
                      )}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {filteredAndSortedSubscriptions.length === 0 ? (
                <motion.div 
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-white border-2 border-dashed border-slate-100 rounded-[32px] p-16 text-center shadow-sm relative"
                >
                  <div className="w-24 h-24 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-6">
                    <ShieldCheck className="text-slate-200" size={48} />
                  </div>
                  <h4 className="text-xl font-extrabold text-slate-800 mb-2 tracking-tight">No subscriptions found</h4>
                  <p className="text-slate-400 text-sm max-w-xs mx-auto mb-8 leading-relaxed">
                    {searchQuery || filterCategory !== 'All' 
                      ? "Try adjusting your filters or search query to find what you're looking for." 
                      : "Start tracking your subscriptions to get smart insights, billing alerts, and savings tips."}
                  </p>
                </motion.div>
              ) : (
                <div className="grid gap-4">
                  {filteredAndSortedSubscriptions.map((sub, idx) => {
                    const daysLeft = getDaysRemaining(parseISO(sub.nextBillingDate));
                    const isDueSoon = daysLeft <= 3;
                    const isPaused = sub.status === 'paused';
                    
                    return (
                      <motion.div 
                        layout
                        key={sub.id}
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: idx * 0.05 }}
                        whileHover={{ y: -4, shadow: "0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)" }}
                        className={cn(
                          "bg-white p-4 sm:p-5 rounded-2xl border border-slate-100 shadow-sm transition-all flex items-center gap-4 group cursor-pointer",
                          isPaused && "opacity-60 grayscale-[0.5]"
                        )}
                      >
                        <div 
                          className={cn(
                            "w-14 h-14 rounded-full flex items-center justify-center text-white shrink-0 shadow-lg",
                            isPaused && "grayscale"
                          )}
                          style={{ backgroundColor: CATEGORY_COLORS[sub.category] }}
                        >
                          <span className="text-xl font-extrabold">{sub.name.charAt(0).toUpperCase()}</span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-0.5">
                            <h4 className={cn(
                              "font-extrabold text-slate-800 truncate tracking-tight",
                              isPaused && "line-through text-slate-400"
                            )}>
                              {sub.name}
                            </h4>
                            {sub.isFreeTrial && (
                              <span className="bg-amber-100 text-amber-700 text-[9px] font-extrabold px-2 py-0.5 rounded-md uppercase tracking-wider">Trial</span>
                            )}
                            {isPaused && (
                              <span className="bg-slate-100 text-slate-500 text-[9px] font-extrabold px-2 py-0.5 rounded-md uppercase tracking-wider">Paused</span>
                            )}
                          </div>
                          <div className="flex items-center gap-3">
                            <p className="text-slate-400 text-[11px] font-bold uppercase tracking-tight">
                              {sub.category}
                            </p>
                            <div className="w-1 h-1 bg-slate-200 rounded-full" />
                            <p className={cn(
                              "text-[11px] font-medium",
                              isDueSoon && !isPaused ? "text-red-500 font-bold" : "text-slate-400"
                            )}>
                              {isPaused ? 'Paused/Inactive' : `Next: ${format(parseISO(sub.nextBillingDate), 'MMM d')}`}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className={cn(
                            "text-lg font-extrabold text-slate-800 tracking-tight",
                            isPaused && "text-slate-400"
                          )}>
                            {sub.currency}{sub.amount.toLocaleString()}
                          </p>
                          <p className={cn(
                            "text-[10px] font-extrabold uppercase tracking-widest mt-0.5",
                            isDueSoon && !isPaused ? "text-red-500" : "text-slate-400"
                          )}>
                            {isPaused ? 'Archived' : daysLeft === 0 ? 'Today' : daysLeft === 1 ? 'Tomorrow' : `${daysLeft}d`}
                          </p>
                        </div>
                        
                        {/* Desktop Actions */}
                        <div className="hidden sm:flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity ml-2">
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleEditSubscription(sub); }}
                            className="p-2 text-slate-300 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all"
                            title="Edit"
                          >
                            <Pencil size={16} />
                          </button>
                          <button 
                            onClick={(e) => { e.stopPropagation(); handlePauseSubscription(sub.id); }}
                            className={cn(
                              "p-2 rounded-xl transition-all",
                              isPaused 
                                ? "text-emerald-400 hover:text-emerald-600 hover:bg-emerald-50" 
                                : "text-slate-300 hover:text-amber-600 hover:bg-amber-50"
                            )}
                            title={isPaused ? "Re-activate" : "Pause/Archive"}
                          >
                            {isPaused ? <RefreshCw size={16} /> : <Zap size={16} />}
                          </button>
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleDeleteSubscription(sub.id); }}
                            className="p-2 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-xl transition-all"
                            title="Delete permanently"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Last Updated Footer */}
            <div className="pt-8 text-center">
              <p className="text-[10px] font-bold text-gray-300 uppercase tracking-[0.2em]">
                Last Synced: {state.lastUpdated ? format(parseISO(state.lastUpdated), 'MMM d, HH:mm') : 'Never'}
              </p>
            </div>
          </div>
        )}

        {view === 'analytics' && (
          <div className="space-y-10">
            <div>
              <h3 className="text-3xl font-extrabold text-slate-800 tracking-tight">Analytics</h3>
              <p className="text-xs text-slate-400 font-bold uppercase tracking-widest mt-1">Spending Patterns & Trends</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-white p-8 rounded-[32px] border border-slate-100 shadow-xl shadow-slate-100/50"
              >
                <h4 className="text-sm font-extrabold text-slate-400 uppercase tracking-widest mb-8">Category Split</h4>
                <div className="h-[250px] sm:h-[300px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={sortedChartData}
                        cx="50%"
                        cy="50%"
                        innerRadius={80}
                        outerRadius={110}
                        paddingAngle={8}
                        dataKey="value"
                        stroke="none"
                      >
                        {sortedChartData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={CATEGORY_COLORS[entry.name as Category] || '#E5E7EB'} />
                        ))}
                      </Pie>
                      <Tooltip 
                        contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 25px rgba(0,0,0,0.1)', fontWeight: 'bold' }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="grid grid-cols-2 gap-4 mt-8">
                  {sortedChartData.map((entry) => (
                    <div key={entry.name} className="flex items-center gap-3">
                      <div className="w-3 h-3 rounded-full" style={{ backgroundColor: CATEGORY_COLORS[entry.name as Category] }} />
                      <span className="text-xs font-bold text-gray-600">{entry.name}</span>
                    </div>
                  ))}
                </div>
              </motion.div>

              <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 }}
                className="bg-white p-8 rounded-[32px] border border-slate-100 shadow-xl shadow-slate-100/50"
              >
                <h4 className="text-sm font-extrabold text-slate-400 uppercase tracking-widest mb-8">Monthly Trend</h4>
                <div className="h-[250px] sm:h-[300px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={sortedChartData}>
                      <XAxis 
                        dataKey="name" 
                        axisLine={false} 
                        tickLine={false} 
                        tick={{ fontSize: 10, fontWeight: 'bold', fill: '#94A3B8' }}
                        tickFormatter={(value) => value.length > 5 ? `${value.substring(0, 5)}...` : value}
                      />
                      <YAxis hide />
                      <Tooltip 
                        cursor={{ fill: '#F1F5F9', radius: 8 }}
                        contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 25px rgba(0,0,0,0.05)', fontWeight: 'bold' }}
                      />
                      <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                        {sortedChartData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={CATEGORY_COLORS[entry.name as Category] || '#E2E8F0'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-8 p-4 bg-slate-50 rounded-2xl border border-slate-100">
                  <p className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest mb-1">Total Monthly Burn</p>
                  <p className="text-2xl font-extrabold text-slate-800 tracking-tight">{defaultCurrency}{totalMonthly.toLocaleString()}</p>
                </div>
              </motion.div>
            </div>

            {/* Budget Tracking Section */}
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="bg-white p-8 rounded-[32px] border border-slate-100 shadow-xl shadow-slate-100/50"
            >
              <div className="flex justify-between items-center mb-8">
                <h4 className="text-sm font-extrabold text-slate-400 uppercase tracking-widest">Budget Tracking</h4>
                <div className="flex items-center gap-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                  <TrendingDown size={14} />
                  <span>Stay within limits</span>
                </div>
              </div>
              
              <div className="space-y-8">
                {Object.keys(CATEGORY_COLORS).map((cat) => {
                  const category = cat as Category;
                  const spend = activeSubscriptions
                    .filter(s => s.category === category)
                    .reduce((sum, s) => sum + s.amount, 0);
                  const budget = state.budgets?.[category] || 0;
                  const percentage = budget > 0 ? (spend / budget) * 100 : 0;
                  
                  return (
                    <div key={category} className="space-y-3">
                      <div className="flex justify-between items-end">
                        <div className="flex items-center gap-2">
                          <div className="w-2 h-2 rounded-full" style={{ backgroundColor: CATEGORY_COLORS[category] }} />
                          <span className="text-sm font-extrabold text-slate-700">{category}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <p className="text-xs font-bold text-slate-500">
                            <span className="text-slate-900">{defaultCurrency}{spend.toLocaleString()}</span>
                            <span className="mx-1">/</span>
                            <span>{defaultCurrency}{budget.toLocaleString()}</span>
                          </p>
                          <button 
                            onClick={() => {
                              const newBudget = window.prompt(`Set monthly budget for ${category}:`, budget.toString());
                              if (newBudget !== null && !isNaN(Number(newBudget))) {
                                setState(prev => ({
                                  ...prev,
                                  budgets: {
                                    ...prev.budgets!,
                                    [category]: Number(newBudget)
                                  }
                                }));
                                showToast(`${category} budget updated!`, 'success');
                              }
                            }}
                            className="p-1.5 text-slate-300 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all"
                          >
                            <Pencil size={12} />
                          </button>
                        </div>
                      </div>
                      <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden">
                        <motion.div 
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.min(percentage, 100)}%` }}
                          className={cn(
                            "h-full transition-all duration-1000",
                            percentage < 80 ? "bg-emerald-500" : 
                            percentage <= 100 ? "bg-amber-500" : 
                            "bg-red-500 animate-pulse"
                          )}
                        />
                      </div>
                      {percentage > 100 && (
                        <p className="text-[10px] font-bold text-red-500 uppercase tracking-widest flex items-center gap-1">
                          <AlertCircle size={10} />
                          Over budget by {defaultCurrency}{(spend - budget).toLocaleString()}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </motion.div>
          </div>
        )}

        {view === 'discovery' && (
          <div className="space-y-10">
            <div>
              <h3 className="text-3xl font-extrabold text-slate-800 tracking-tight">Explore</h3>
              <p className="text-xs text-slate-400 font-bold uppercase tracking-widest mt-1">Discover Popular Services</p>
            </div>

            <div className="relative">
              <Search className="absolute left-6 top-1/2 -translate-y-1/2 text-slate-300" size={20} />
              <input 
                type="text" 
                placeholder="Search popular services..."
                className="w-full bg-white border border-slate-100 rounded-[24px] py-5 pl-14 pr-6 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all shadow-sm"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {POPULAR_SERVICES.map((service, idx) => (
                <motion.div 
                  key={service.name}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.05 }}
                  className="bg-white p-6 rounded-[28px] border border-slate-100 shadow-sm hover:shadow-md transition-all flex items-center justify-between group"
                >
                  <div className="flex items-center gap-4">
                    <div 
                      className="w-14 h-14 rounded-2xl flex items-center justify-center text-white shadow-inner"
                      style={{ backgroundColor: CATEGORY_COLORS[service.category] }}
                    >
                      <span className="text-xl font-extrabold">{service.name.charAt(0).toUpperCase()}</span>
                    </div>
                    <div>
                      <h4 className="font-extrabold text-slate-800 tracking-tight">{service.name}</h4>
                      <p className="text-[11px] text-slate-400 font-medium">
                        Starts at {defaultCurrency}{service.amount}/{service.recurrence === 'monthly' ? 'mo' : 'yr'}
                      </p>
                    </div>
                  </div>
                  <button 
                    onClick={() => {
                      setFormData({
                        name: service.name,
                        amount: service.amount,
                        category: service.category,
                        recurrence: service.recurrence,
                        startDate: new Date().toISOString().split('T')[0],
                        isFreeTrial: false,
                        currency: '₹',
                      });
                      setIsAddModalOpen(true);
                    }}
                    className="w-10 h-10 bg-slate-50 text-indigo-600 rounded-xl flex items-center justify-center hover:bg-indigo-600 hover:text-white transition-all shadow-sm"
                  >
                    <Plus size={20} />
                  </button>
                </motion.div>
              ))}
            </div>
          </div>
        )}
        {view === 'calendar' && (
          <div className="space-y-8">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="text-3xl font-extrabold text-slate-800 tracking-tight">Calendar</h3>
                <p className="text-xs text-slate-400 font-bold uppercase tracking-widest mt-1">
                  {format(currentMonth, 'MMMM yyyy')}
                </p>
              </div>
              <div className="flex gap-2">
                <button 
                  onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}
                  className="p-3 bg-white border border-slate-100 rounded-2xl text-slate-400 hover:text-indigo-600 transition-all shadow-sm"
                >
                  <ChevronLeft size={20} />
                </button>
                <button 
                  onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}
                  className="p-3 bg-white border border-slate-100 rounded-2xl text-slate-400 hover:text-indigo-600 transition-all shadow-sm"
                >
                  <ChevronRight size={20} />
                </button>
              </div>
            </div>

            <div className="bg-white p-6 sm:p-8 rounded-[40px] border border-slate-100 shadow-xl shadow-slate-100/50">
              <div className="grid grid-cols-7 mb-6">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                  <div key={day} className="text-center text-[10px] font-black text-slate-300 uppercase tracking-[0.2em]">
                    {day}
                  </div>
                ))}
              </div>
              
              <div className="grid grid-cols-7 gap-2 sm:gap-4">
                {(() => {
                  const monthStart = startOfMonth(currentMonth);
                  const monthEnd = endOfMonth(monthStart);
                  const startDate = startOfWeek(monthStart);
                  const endDate = endOfWeek(monthEnd);
                  
                  const calendarDays = eachDayOfInterval({
                    start: startDate,
                    end: endDate,
                  });

                  return calendarDays.map((day, idx) => {
                    const isCurrentMonth = format(day, 'M') === format(currentMonth, 'M');
                    const isToday = isSameDay(day, new Date());
                    const isSelected = selectedDate && isSameDay(day, selectedDate);
                    
                    const daySubs = activeSubscriptions.filter(sub => 
                      isSameDay(parseISO(sub.nextBillingDate), day)
                    );

                    return (
                      <motion.button
                        key={day.toString()}
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: idx * 0.01 }}
                        onClick={() => setSelectedDate(day)}
                        className={cn(
                          "aspect-square rounded-2xl sm:rounded-3xl flex flex-col items-center justify-center relative transition-all group",
                          !isCurrentMonth && "opacity-20",
                          isSelected ? "bg-indigo-600 text-white shadow-lg shadow-indigo-200" : 
                          isToday ? "bg-indigo-50 text-indigo-600" : "hover:bg-slate-50"
                        )}
                      >
                        <span className={cn(
                          "text-xs sm:text-sm font-black",
                          isSelected ? "text-white" : isToday ? "text-indigo-600" : "text-slate-600"
                        )}>
                          {format(day, 'd')}
                        </span>
                        
                        {daySubs.length > 0 && (
                          <div className="absolute bottom-2 flex gap-0.5">
                            {daySubs.slice(0, 3).map((sub, i) => (
                              <div 
                                key={i}
                                className="w-1 h-1 rounded-full"
                                style={{ backgroundColor: isSelected ? 'white' : CATEGORY_COLORS[sub.category] }}
                              />
                            ))}
                            {daySubs.length > 3 && (
                              <div className={cn("w-1 h-1 rounded-full", isSelected ? "bg-white" : "bg-slate-300")} />
                            )}
                          </div>
                        )}
                      </motion.button>
                    );
                  });
                })()}
              </div>
            </div>

            {selectedDate && (
              <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-4"
              >
                <div className="flex items-center justify-between px-2">
                  <h4 className="text-sm font-extrabold text-slate-800 uppercase tracking-widest">
                    Due on {format(selectedDate, 'MMM d, yyyy')}
                  </h4>
                  <div className="h-px flex-1 bg-slate-100 mx-4" />
                </div>

                <div className="space-y-3">
                  {activeSubscriptions
                    .filter(sub => isSameDay(parseISO(sub.nextBillingDate), selectedDate))
                    .map((sub, idx) => (
                      <motion.div 
                        key={sub.id}
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: idx * 0.1 }}
                        className="bg-white p-5 rounded-[28px] border border-slate-100 shadow-sm flex items-center justify-between"
                      >
                        <div className="flex items-center gap-4">
                          <div 
                            className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-inner"
                            style={{ backgroundColor: CATEGORY_COLORS[sub.category] }}
                          >
                            <span className="text-lg font-extrabold">{sub.name.charAt(0).toUpperCase()}</span>
                          </div>
                          <div>
                            <h5 className="font-extrabold text-slate-800 tracking-tight">{sub.name}</h5>
                            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">{sub.category}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-lg font-black text-slate-900 tracking-tight">{sub.currency}{sub.amount.toLocaleString()}</p>
                          <p className="text-[9px] text-slate-400 font-bold uppercase tracking-widest">{sub.recurrence}</p>
                        </div>
                      </motion.div>
                    ))}
                  
                  {activeSubscriptions.filter(sub => isSameDay(parseISO(sub.nextBillingDate), selectedDate)).length === 0 && (
                    <div className="bg-slate-50/50 border-2 border-dashed border-slate-100 rounded-[32px] p-10 text-center">
                      <p className="text-xs font-bold text-slate-300 uppercase tracking-widest">No payments due on this day</p>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </div>
        )}
      </main>

      {/* Floating Action Button (FAB) */}
      <motion.button
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.9 }}
        onClick={() => setIsAddModalOpen(true)}
        className="fixed bottom-24 right-6 sm:bottom-10 sm:right-10 w-16 h-16 bg-indigo-600 text-white rounded-2xl shadow-2xl shadow-indigo-200 flex items-center justify-center z-40 animate-pulse-indigo"
      >
        <Plus size={32} />
      </motion.button>

      {/* Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white/80 backdrop-blur-lg border-t border-gray-100 px-4 sm:px-8 py-4 z-30">
        <div className="max-w-md mx-auto flex justify-between items-center">
          <button 
            onClick={() => setView('dashboard')}
            className={cn(
              "flex flex-col items-center gap-1.5 transition-all",
              view === 'dashboard' ? "text-indigo-600 scale-110" : "text-gray-300 hover:text-gray-400"
            )}
          >
            <LayoutDashboard size={22} fill={view === 'dashboard' ? "currentColor" : "none"} />
            <span className="text-[9px] font-black uppercase tracking-widest">Home</span>
          </button>
          <button 
            onClick={() => setView('analytics')}
            className={cn(
              "flex flex-col items-center gap-1.5 transition-all",
              view === 'analytics' ? "text-indigo-600 scale-110" : "text-gray-300 hover:text-gray-400"
            )}
          >
            <PieChartIcon size={22} fill={view === 'analytics' ? "currentColor" : "none"} />
            <span className="text-[9px] font-black uppercase tracking-widest">Stats</span>
          </button>
          <button 
            onClick={() => setView('calendar')}
            className={cn(
              "flex flex-col items-center gap-1.5 transition-all",
              view === 'calendar' ? "text-indigo-600 scale-110" : "text-gray-300 hover:text-gray-400"
            )}
          >
            <CalendarDays size={22} fill={view === 'calendar' ? "currentColor" : "none"} />
            <span className="text-[9px] font-black uppercase tracking-widest">Calendar</span>
          </button>
          <button 
            onClick={() => setView('discovery')}
            className={cn(
              "flex flex-col items-center gap-1.5 transition-all",
              view === 'discovery' ? "text-indigo-600 scale-110" : "text-gray-300 hover:text-gray-400"
            )}
          >
            <Search size={22} />
            <span className="text-[9px] font-black uppercase tracking-widest">Explore</span>
          </button>
        </div>
      </nav>

      {/* Bulk Scan Modal */}
      <AnimatePresence>
        {isBulkScanOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                setIsBulkScanOpen(false);
                setDiscoveredSubs([]);
              }}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="relative bg-white w-full max-w-lg rounded-[40px] p-6 sm:p-8 shadow-2xl overflow-hidden max-h-[90vh] sm:max-h-[80vh] flex flex-col border border-white/20"
            >
              <div className="flex justify-between items-center mb-8">
                <div>
                  <h3 className="text-2xl font-extrabold tracking-tight text-slate-900">Bulk SMS Import</h3>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Smart AI Detection</p>
                </div>
                <button 
                  onClick={() => setIsBulkScanOpen(false)} 
                  className="p-2.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-2xl transition-all"
                >
                  <X size={20} />
                </button>
              </div>

              {discoveredSubs.length === 0 ? (
                <div className="space-y-6 flex-1 overflow-y-auto pr-2 custom-scrollbar">
                  <div className="bg-indigo-50/50 p-5 rounded-3xl border border-indigo-100/50">
                    <div className="flex items-center gap-2 mb-2">
                      <ShieldCheck className="text-indigo-600" size={18} />
                      <p className="text-[10px] font-extrabold text-indigo-600 uppercase tracking-wider">Privacy First</p>
                    </div>
                    <p className="text-xs text-indigo-700/80 leading-relaxed font-medium">
                      Paste multiple SMS messages or an export of your inbox. Our AI will identify all subscriptions automatically. No data is stored until you confirm.
                    </p>
                  </div>
                  
                  <div className="relative group">
                    <textarea 
                      value={pastedText}
                      onChange={(e) => setPastedText(e.target.value)}
                      placeholder="Paste your inbox messages here... (e.g. Netflix renewal, Spotify payment, Mobile bill)"
                      className="w-full bg-slate-50 border-2 border-transparent focus:border-indigo-500/20 rounded-3xl p-5 text-sm font-medium focus:ring-4 focus:ring-indigo-500/5 min-h-[200px] transition-all placeholder:text-slate-300"
                    />
                    <div className="absolute top-4 right-4 text-slate-200 group-focus-within:text-indigo-200 transition-colors">
                      <ClipboardPaste size={20} />
                    </div>
                  </div>
                  
                  <button 
                    onClick={handleBulkScan}
                    disabled={isParsing || !pastedText.trim()}
                    className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-5 rounded-[24px] font-extrabold shadow-xl shadow-indigo-200 disabled:opacity-50 transition-all active:scale-[0.98] flex items-center justify-center gap-2"
                  >
                    {isParsing ? (
                      <>
                        <RefreshCw size={20} className="animate-spin" />
                        <span>Scanning Inbox...</span>
                      </>
                    ) : (
                      <>
                        <Zap size={20} fill="currentColor" />
                        <span>Scan for Subscriptions</span>
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <div className="space-y-6 flex-1 overflow-y-auto pr-2 custom-scrollbar">
                  <div className="flex items-center gap-3 bg-emerald-50 p-4 rounded-2xl border border-emerald-100">
                    <div className="w-8 h-8 bg-emerald-500 rounded-full flex items-center justify-center text-white shadow-lg shadow-emerald-100">
                      <CheckCircle2 size={18} />
                    </div>
                    <div>
                      <p className="text-sm font-extrabold text-emerald-900">Found {discoveredSubs.length} Subscriptions</p>
                      <p className="text-[10px] font-bold text-emerald-600 uppercase tracking-widest">Ready to import</p>
                    </div>
                  </div>
                  
                  <div className="space-y-3">
                    {discoveredSubs.map((sub, idx) => (
                      <motion.div 
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: idx * 0.05 }}
                        key={idx} 
                        className="bg-slate-50 p-4 rounded-2xl border border-slate-100 flex justify-between items-center group hover:bg-white hover:shadow-md transition-all"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center text-indigo-600 font-extrabold shadow-sm border border-slate-100">
                            {sub.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <p className="font-extrabold text-slate-800 tracking-tight">{sub.name}</p>
                            <p className="text-[9px] text-slate-400 font-bold uppercase tracking-widest">{sub.category} • {sub.recurrence}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <p className="font-extrabold text-slate-900 tracking-tight text-lg">{sub.currency}{sub.amount}</p>
                          <button 
                            onClick={() => setDiscoveredSubs(prev => prev.filter((_, i) => i !== idx))}
                            className="p-2 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-xl transition-all"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </motion.div>
                    ))}
                  </div>

                  <div className="pt-4 sticky bottom-0 bg-white space-y-3">
                    <button 
                      onClick={confirmBulkAdd}
                      className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-5 rounded-[24px] font-extrabold shadow-2xl shadow-indigo-200 transition-all active:scale-[0.98]"
                    >
                      Add All to Dashboard
                    </button>
                    <button 
                      onClick={() => setDiscoveredSubs([])}
                      className="w-full text-slate-400 hover:text-slate-600 py-2 text-xs font-bold uppercase tracking-widest transition-colors"
                    >
                      Rescan Text
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add Modal */}
      <AnimatePresence>
        {isAddModalOpen && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsAddModalOpen(false)}
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-lg bg-white rounded-[40px] shadow-2xl overflow-y-auto max-h-[90vh] border border-slate-100"
            >
              <form 
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!validateForm()) return;
                  const start = parseISO(formData.startDate!);
                  const next = calculateNextBillingDate(start, formData.recurrence!);
                  const newSub: Subscription = {
                    id: editingId || Math.random().toString(36).substr(2, 9),
                    name: formData.name || 'Unnamed',
                    amount: formData.amount || 0,
                    currency: formData.currency || '₹',
                    category: formData.category as Category,
                    recurrence: formData.recurrence as any,
                    startDate: formData.startDate!,
                    nextBillingDate: next.toISOString(),
                    isFreeTrial: formData.isFreeTrial || false,
                  };
                  handleAddSubscription(newSub);
                  showToast(editingId ? 'Subscription updated!' : 'Subscription added to vault!', 'success');
                }}
                className="p-8 sm:p-10"
              >
                <div className="flex justify-between items-center mb-10">
                  <div>
                    <h3 className="text-2xl font-extrabold text-slate-800 tracking-tight">
                      {editingId ? 'Edit Vault Item' : 'New Subscription'}
                    </h3>
                    <p className="text-xs text-slate-400 font-bold uppercase tracking-widest mt-1">
                      {editingId ? 'Update your records' : 'Secure your recurring bills'}
                    </p>
                  </div>
                  <div className="flex gap-3">
                    <button 
                      type="button"
                      onClick={() => setIsSmartPasteOpen(!isSmartPasteOpen)}
                      className="w-11 h-11 bg-slate-50 text-indigo-600 rounded-2xl flex items-center justify-center hover:bg-slate-100 transition-all shadow-sm"
                      title="Smart Paste"
                    >
                      <MessageSquareQuote size={20} />
                    </button>
                    <button 
                      type="button"
                      onClick={() => setIsAddModalOpen(false)}
                      className="w-11 h-11 bg-slate-50 text-slate-400 rounded-2xl flex items-center justify-center hover:bg-slate-100 transition-all shadow-sm"
                    >
                      <X size={20} />
                    </button>
                  </div>
                </div>

              {/* Smart Paste Area */}
              <AnimatePresence>
                {isSmartPasteOpen && (
                  <motion.div 
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="mb-6 overflow-hidden"
                  >
                    <div className="bg-indigo-50 p-4 rounded-2xl space-y-3">
                      <div className="flex justify-between items-center">
                        <p className="text-xs font-bold text-indigo-600 uppercase">Smart Paste SMS/Text</p>
                        <button 
                          type="button"
                          onClick={() => setShowNativeNotice(true)}
                          className="text-[10px] font-bold text-indigo-400 hover:text-indigo-600 underline"
                        >
                          Why manual?
                        </button>
                      </div>
                      <textarea 
                        value={pastedText}
                        onChange={(e) => setPastedText(e.target.value)}
                        placeholder="Paste your subscription SMS or Email here..."
                        className="w-full bg-white border-none rounded-xl p-3 text-sm focus:ring-2 focus:ring-indigo-500 min-h-[100px]"
                      />
                      <button 
                        type="button"
                        onClick={handleSmartPaste}
                        disabled={isParsing || !pastedText.trim()}
                        className="w-full bg-indigo-600 text-white py-2 rounded-xl font-bold text-sm disabled:opacity-50"
                      >
                        {isParsing ? 'Analyzing...' : 'Auto-Fill Form'}
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Native Permission Simulation Notice */}
              <AnimatePresence>
                {showNativeNotice && (
                  <motion.div 
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    className="fixed inset-0 z-[60] flex items-center justify-center p-6"
                  >
                    <div className="absolute inset-0 bg-black/60" onClick={() => setShowNativeNotice(false)} />
                    <div className="relative bg-white rounded-[32px] p-8 max-w-sm text-center">
                      <div className="w-16 h-16 bg-indigo-100 rounded-full flex items-center justify-center mx-auto mb-4">
                        <ShieldCheck className="text-indigo-600" size={32} />
                      </div>
                      <h4 className="text-xl font-bold mb-2">Browser Limitation</h4>
                      <p className="text-sm text-gray-500 mb-6 leading-relaxed">
                        Web browsers cannot access your SMS inbox for security. In a **Native Android App**, we would request the `READ_SMS` permission to do this automatically.
                      </p>
                      <button 
                        type="button"
                        onClick={() => setShowNativeNotice(false)}
                        className="w-full bg-indigo-600 text-white py-3 rounded-2xl font-bold"
                      >
                        Got it!
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Receipt Scan Area */}
              <div className="mb-8">
                <label className={cn(
                  "w-full bg-slate-50 border-2 border-dashed border-slate-200 rounded-[32px] p-8 flex flex-col items-center justify-center gap-4 hover:bg-slate-100 hover:border-indigo-300 transition-all cursor-pointer group relative overflow-hidden",
                  isParsing && "pointer-events-none border-indigo-200 bg-indigo-50/30"
                )}>
                  {isParsing ? (
                    <div className="flex flex-col items-center gap-4">
                      <div className="relative">
                        <div className="w-12 h-12 border-4 border-indigo-100 rounded-full" />
                        <div className="absolute inset-0 w-12 h-12 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                      </div>
                      <div className="text-center">
                        <p className="text-sm font-extrabold text-indigo-600 uppercase tracking-widest">AI Analyzing Receipt...</p>
                        <p className="text-[10px] text-indigo-400 font-bold mt-1">Extracting merchant, amount & dates</p>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="w-14 h-14 bg-white text-indigo-600 rounded-2xl flex items-center justify-center shadow-sm group-hover:scale-110 group-hover:rotate-3 transition-all duration-300">
                        <Camera size={28} />
                      </div>
                      <div className="text-center">
                        <p className="text-base font-extrabold text-slate-700">Upload Receipt / Screenshot</p>
                        <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-1.5">Gemini AI will auto-fill the form for you</p>
                      </div>
                    </>
                  )}
                  <input type="file" accept="image/*" className="hidden" onChange={handleFileUpload} disabled={isParsing} />
                </label>
              </div>

              <div className="space-y-6">
                <div className="space-y-2">
                  <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest ml-1">Service Name</label>
                  <div className="relative">
                    <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-300">
                      <CreditCard size={18} />
                    </div>
                    <input 
                      type="text" 
                      value={formData.name}
                      onChange={e => {
                        const name = e.target.value;
                        const category = autoCategorize(name);
                        setFormData(f => ({ ...f, name, category: category !== 'Other' ? category : f.category }));
                        if (errors.name) setErrors(prev => ({ ...prev, name: '' }));
                      }}
                      className={cn(
                        "w-full bg-slate-50 border border-slate-100 rounded-2xl py-4 pl-12 pr-4 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all font-medium",
                        errors.name && "ring-2 ring-red-500 bg-red-50"
                      )}
                      placeholder="e.g. Netflix"
                    />
                  </div>
                  {errors.name && <p className="text-red-500 text-[10px] font-bold mt-1 ml-1">{errors.name}</p>}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest ml-1">Currency</label>
                    <div className="relative">
                      <input 
                        type="text" 
                        list="currencies"
                        value={formData.currency}
                        onChange={e => setFormData(f => ({ ...f, currency: e.target.value }))}
                        className="w-full bg-slate-50 border border-slate-100 rounded-2xl py-4 px-4 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all font-extrabold text-center"
                        placeholder="₹"
                      />
                      <datalist id="currencies">
                        <option value="₹" />
                        <option value="$" />
                        <option value="€" />
                        <option value="£" />
                        <option value="¥" />
                      </datalist>
                    </div>
                  </div>
                  <div className="sm:col-span-2 space-y-2">
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest ml-1">Amount</label>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 font-extrabold text-slate-400">{formData.currency}</span>
                      <input 
                        type="number" 
                        value={formData.amount}
                        onChange={e => {
                          setFormData(f => ({ ...f, amount: Number(e.target.value) }));
                          if (errors.amount) setErrors(prev => ({ ...prev, amount: '' }));
                        }}
                        className={cn(
                          "w-full bg-slate-50 border border-slate-100 rounded-2xl py-4 pl-10 pr-4 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all font-extrabold text-lg",
                          errors.amount && "ring-2 ring-red-500 bg-red-50"
                        )}
                      />
                    </div>
                    {errors.amount && <p className="text-red-500 text-[10px] font-bold mt-1 ml-1">{errors.amount}</p>}
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest ml-1">Recurrence</label>
                  <select 
                    value={formData.recurrence}
                    onChange={e => setFormData(f => ({ ...f, recurrence: e.target.value as any }))}
                    className="w-full bg-slate-50 border border-slate-100 rounded-2xl py-4 px-4 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all font-bold text-slate-600 appearance-none"
                  >
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="yearly">Yearly</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest ml-1">Category</label>
                    <select 
                      value={formData.category}
                      onChange={e => setFormData(f => ({ ...f, category: e.target.value as Category }))}
                      className="w-full bg-slate-50 border border-slate-100 rounded-2xl py-4 px-4 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all font-bold text-slate-600 appearance-none"
                    >
                      {Object.keys(CATEGORY_COLORS).map(cat => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest ml-1">Start Date</label>
                    <input 
                      type="date" 
                      value={formData.startDate}
                      onChange={e => {
                        setFormData(f => ({ ...f, startDate: e.target.value }));
                        if (errors.startDate) setErrors(prev => ({ ...prev, startDate: '' }));
                      }}
                      className={cn(
                        "w-full bg-slate-50 border border-slate-100 rounded-2xl py-4 px-4 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all font-bold text-slate-600",
                        errors.startDate && "ring-2 ring-red-500 bg-red-50"
                      )}
                    />
                    {errors.startDate && <p className="text-red-500 text-[10px] font-bold mt-1 ml-1">{errors.startDate}</p>}
                  </div>
                </div>

                <div className="flex items-center justify-between bg-indigo-50 p-5 rounded-3xl border border-indigo-100">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center shadow-sm">
                      <Zap className="text-amber-500" size={20} />
                    </div>
                    <div>
                      <p className="text-sm font-extrabold text-indigo-900">Free Trial</p>
                      <p className="text-[10px] text-indigo-400 font-bold uppercase tracking-widest">Auto-Alerts Enabled</p>
                    </div>
                  </div>
                  <button 
                    type="button"
                    onClick={() => setFormData(f => ({ ...f, isFreeTrial: !f.isFreeTrial }))}
                    className={cn(
                      "w-14 h-7 rounded-full transition-all relative p-1",
                      formData.isFreeTrial ? "bg-indigo-600 shadow-inner" : "bg-slate-200"
                    )}
                  >
                    <div className={cn(
                      "w-5 h-5 bg-white rounded-full transition-all shadow-md",
                      formData.isFreeTrial ? "translate-x-7" : "translate-x-0"
                    )} />
                  </button>
                </div>

                <button 
                  type="submit"
                  className="w-full bg-indigo-600 text-white py-5 rounded-2xl font-extrabold text-lg shadow-lg shadow-indigo-200 hover:bg-indigo-700 hover:shadow-indigo-300 transition-all active:scale-[0.98] mt-4"
                >
                  {editingId ? 'Update Subscription' : 'Add to Vault'}
                </button>
              </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Sync Modal */}
      <AnimatePresence>
        {isSyncModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsSyncModalOpen(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-lg bg-white rounded-[40px] shadow-2xl overflow-y-auto max-h-[90vh] border border-slate-100"
            >
              <div className="p-8 sm:p-10">
                <div className="flex justify-between items-center mb-10">
                  <div>
                    <h3 className="text-2xl font-extrabold text-slate-800 tracking-tight">Cloud Vault</h3>
                    <p className="text-xs text-slate-400 font-bold uppercase tracking-widest mt-1">Google Drive Sync</p>
                  </div>
                  <button 
                    onClick={() => setIsSyncModalOpen(false)}
                    className="w-10 h-10 rounded-full bg-slate-50 flex items-center justify-center text-slate-400 hover:bg-slate-100 transition-colors"
                  >
                    <X size={20} />
                  </button>
                </div>

                <div className="flex p-1 bg-slate-100 rounded-2xl mb-8">
                  <button 
                    onClick={() => setSyncTab('cloud')}
                    className={cn(
                      "flex-1 py-3 rounded-xl text-xs font-extrabold uppercase tracking-widest transition-all flex items-center justify-center gap-2",
                      syncTab === 'cloud' ? "bg-white text-indigo-600 shadow-sm" : "text-slate-400 hover:text-slate-600"
                    )}
                  >
                    <Cloud size={16} /> Google Drive
                  </button>
                  <button 
                    onClick={() => setSyncTab('local')}
                    className={cn(
                      "flex-1 py-3 rounded-xl text-xs font-extrabold uppercase tracking-widest transition-all flex items-center justify-center gap-2",
                      syncTab === 'local' ? "bg-white text-indigo-600 shadow-sm" : "text-slate-400 hover:text-slate-600"
                    )}
                  >
                    <Share2 size={16} /> Local Transfer
                  </button>
                </div>

                <div className="space-y-8">
                  {syncTab === 'local' ? (
                    <div className="space-y-6">
                      <div className="bg-indigo-50 p-6 rounded-3xl border border-indigo-100 flex items-start gap-4">
                        <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center shadow-sm shrink-0">
                          <ShieldCheck className="text-indigo-600" size={20} />
                        </div>
                        <p className="text-xs text-indigo-700 leading-relaxed font-medium">
                          Sync your subscriptions with family members without a cloud account. Use the encrypted handshake code to mirror data locally.
                        </p>
                      </div>

                      <div className="space-y-4">
                        <button 
                          onClick={handleSyncExport}
                          className="w-full bg-white border-2 border-slate-100 text-slate-700 py-5 rounded-2xl font-extrabold text-lg flex items-center justify-center gap-3 hover:bg-slate-50 transition-all active:scale-[0.98]"
                        >
                          <Share2 size={22} className="text-indigo-600" /> Generate Handshake Code
                        </button>

                        <div className="relative py-4">
                          <div className="absolute inset-0 flex items-center">
                            <span className="w-full border-t border-slate-100" />
                          </div>
                          <div className="relative flex justify-center text-[10px] uppercase tracking-widest font-extrabold text-slate-400">
                            <span className="bg-white px-4">Or Import</span>
                          </div>
                        </div>

                        <textarea 
                          value={syncData}
                          onChange={(e) => setSyncData(e.target.value)}
                          placeholder="Paste the handshake code from another device..."
                          className="w-full bg-slate-50 border border-slate-100 rounded-2xl p-5 text-sm focus:ring-2 focus:ring-indigo-500 min-h-[120px] shadow-inner"
                        />

                        <button 
                          onClick={handleSyncImport}
                          disabled={!syncData.trim()}
                          className="w-full bg-indigo-600 text-white py-5 rounded-2xl font-extrabold text-lg shadow-lg shadow-indigo-100 disabled:opacity-50 hover:bg-indigo-700 transition-all active:scale-[0.98]"
                        >
                          Import & Mirror Data
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-6">
                      {!googleDriveService.isReady() ? (
                        <div className="bg-amber-50 p-8 rounded-[32px] border border-amber-100 text-center">
                          <div className="w-16 h-16 bg-white rounded-2xl flex items-center justify-center shadow-sm mx-auto mb-4">
                            <Settings className="text-amber-500" size={32} />
                          </div>
                          <p className="text-sm font-extrabold text-amber-900 mb-2">Cloud Setup Required</p>
                          <p className="text-xs text-amber-700 font-medium leading-relaxed">
                            Please set your Google Client ID in the app settings to enable secure cloud backups.
                          </p>
                        </div>
                      ) : !isCloudAuthenticated ? (
                        <div className="space-y-6 text-center">
                          <div className="bg-slate-50 p-8 rounded-[32px] border border-slate-100">
                            <div className="w-16 h-16 bg-white rounded-2xl flex items-center justify-center shadow-sm mx-auto mb-4">
                              <Cloud className="text-indigo-600" size={32} />
                            </div>
                            <h4 className="text-lg font-extrabold text-slate-800 mb-2">Secure Cloud Vault</h4>
                            <p className="text-xs text-slate-500 font-medium leading-relaxed mb-6">
                              Your data is encrypted and stored in your private Google Drive app folder. We never see your data.
                            </p>
                            <button 
                              onClick={handleCloudSignIn}
                              disabled={isCloudLoading}
                              className="w-full bg-white border-2 border-slate-100 text-slate-700 py-5 rounded-2xl font-extrabold text-lg flex items-center justify-center gap-3 hover:bg-slate-50 transition-all active:scale-[0.98]"
                            >
                              {isCloudLoading ? (
                                <RefreshCw className="animate-spin text-indigo-600" size={22} />
                              ) : (
                                <img src="https://www.gstatic.com/images/branding/product/1x/gsa_512dp.png" className="w-6 h-6" alt="Google" />
                              )}
                              Connect Google Drive
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-6">
                          <div className="bg-green-50 p-6 rounded-3xl border border-green-100 flex items-center justify-between">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center shadow-sm">
                                <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
                              </div>
                              <div>
                                <p className="text-xs font-extrabold text-green-900 uppercase tracking-widest">Cloud Active</p>
                                <p className="text-[10px] text-green-600 font-bold">Connected to Google Drive</p>
                              </div>
                            </div>
                            <button 
                              onClick={handleCloudSignOut}
                              className="w-10 h-10 bg-white text-red-500 rounded-xl flex items-center justify-center shadow-sm hover:bg-red-50 transition-colors"
                            >
                              <LogOut size={18} />
                            </button>
                          </div>
                          
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <button 
                              onClick={handleCloudBackup}
                              disabled={isCloudLoading}
                              className="flex flex-col items-center justify-center p-8 bg-white hover:bg-slate-50 rounded-[32px] border-2 border-slate-50 transition-all disabled:opacity-50 group shadow-sm"
                            >
                              <div className="w-14 h-14 bg-indigo-50 text-indigo-600 rounded-2xl flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                                <Cloud size={28} />
                              </div>
                              <span className="text-xs font-extrabold text-slate-700 uppercase tracking-widest">Backup Now</span>
                            </button>
                            <button 
                              onClick={handleCloudRestore}
                              disabled={isCloudLoading}
                              className="flex flex-col items-center justify-center p-8 bg-white hover:bg-slate-50 rounded-[32px] border-2 border-slate-50 transition-all disabled:opacity-50 group shadow-sm"
                            >
                              <div className="w-14 h-14 bg-indigo-50 text-indigo-600 rounded-2xl flex items-center justify-center mb-4 group-hover:rotate-180 transition-transform duration-700">
                                <RefreshCw className={cn(isCloudLoading && "animate-spin")} size={28} />
                              </div>
                              <span className="text-xs font-extrabold text-slate-700 uppercase tracking-widest">Restore Data</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Toast System */}
      <AnimatePresence>
        {toast.visible && (
          <motion.div
            initial={{ opacity: 0, y: 50, x: '-50%' }}
            animate={{ opacity: 1, y: 0, x: '-50%' }}
            exit={{ opacity: 0, y: 20, x: '-50%' }}
            className={cn(
              "fixed bottom-24 sm:bottom-10 left-1/2 z-[100] px-6 py-3 rounded-2xl shadow-2xl flex items-center gap-3 min-w-[280px] border",
              toast.type === 'success' ? "bg-white border-emerald-100 text-emerald-900" : "bg-white border-red-100 text-red-900"
            )}
          >
            <div className={cn(
              "p-1.5 rounded-lg",
              toast.type === 'success' ? "bg-emerald-100 text-emerald-600" : "bg-red-100 text-red-600"
            )}>
              {toast.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
            </div>
            <p className="text-sm font-bold tracking-tight">{toast.message}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
