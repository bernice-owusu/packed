import React, { useState, useRef, useMemo, useEffect } from 'react';
import {
  ShieldCheck,
  Package,
  ShoppingCart,
  TrendingUp,
  Plus,
  Trash2,
  Edit,
  DollarSign,
  Truck,
  Users,
  Tag,
  RefreshCw,
  Phone,
  Mail,
  CheckCircle,
  Clock,
  ArrowRight,
  Upload,
  Image as ImageIcon,
  Search,
  Filter,
  Eye,
  Copy,
  Check,
  ExternalLink,
  Bot,
  Trophy,
  X,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  AlertTriangle,
  Layers,
  Grid,
  List,
  Settings,
  RotateCcw,
  MessageCircle,
  Lock,
  Unlock,
  Download,
  FileText,
  Printer,
  CheckSquare,
  Square,
  Percent,
  BarChart3,
  Share2,
  SlidersHorizontal,
  ArrowUpRight,
  Activity,
  MapPin,
  CreditCard,
  Smartphone,
  BadgePercent,
  Menu,
  MoreVertical,
  Globe,
  Sparkles,
  Flame
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import logo from '../../assets/logo.png';
import logoWhite from '../../assets/logo_white.png';
import { Product, Order, MediaItem, Coupon, Category, SiteContent, HeroSlide, PromoBanner } from '../../types';
import { initialSiteContent } from '../../data/siteContent';
import { compressAndReadImage, formatFileSize, validateImageFile } from '../../utils/imageUtils';
import { isProductFlashDealActive } from '../../utils/flashSaleUtils';
import {
  exportOrdersToCSV,
  exportProductsToCSV,
  exportFullStoreBackup,
  parseStoreBackupFile
} from '../../utils/exportUtils';
import {
  getSupabaseConfig,
  testSupabaseConnection,
  isSupabaseConfigured,
  signInAdmin,
  signOutAdmin,
  getAdminSession,
  getAdminAccessToken,
  onAdminAuthChange,
  updateAdminPassword
} from '../../services/supabase';
import { div } from 'motion/react-client';

export const AdminPage: React.FC<{ onExit: () => void }> = ({ onExit }) => {
  const {
    productList,
    addProduct,
    updateProduct,
    deleteProduct,
    orders,
    updateOrderStatus,
    mediaItems,
    addMediaItem,
    deleteMediaItem,
    coupons,
    addCoupon,
    deleteCoupon,
    toggleCouponStatus,
    categories,
    addCategory,
    updateCategory,
    deleteCategory,
    restoreStoreData,
    currencySymbol,
    addToast,
    setActiveReceiptOrder,
    connectCloudDatabase,
    disconnectCloudDatabase,
    refreshCloudData,
    isCloudSyncActive,
    siteContent,
    updateSiteContent
  } = useApp();

  // ==========================================
  // 0. SECURITY & AUTHENTICATION STATE
  // ==========================================
  const [adminPin, setAdminPin] = useState<string>(() => {
    return localStorage.getItem('dolyn_admin_pin') || '';
  });

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return sessionStorage.getItem('dolyn_admin_auth') === 'true';
  });

  const [enteredPin, setEnteredPin] = useState('');
  const [pinError, setPinError] = useState(false);
  const [isChangingPin, setIsChangingPin] = useState(false);
  const [newPinInput, setNewPinInput] = useState('');
  const pinInputRef = useRef<HTMLInputElement>(null);

  // Cloud admin authentication (Supabase Auth) — required for management writes
  const [cloudAuthReady, setCloudAuthReady] = useState<boolean>(() => !isSupabaseConfigured());
  const [cloudAuthed, setCloudAuthed] = useState<boolean>(false);
  const [cloudAdminEmail, setCloudAdminEmail] = useState<string>('');
  const [adminEmailInput, setAdminEmailInput] = useState('');
  const [adminPasswordInput, setAdminPasswordInput] = useState('');
  const [cloudAuthError, setCloudAuthError] = useState('');
  const [isCloudSigningIn, setIsCloudSigningIn] = useState(false);

  // Admin Password Change State
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [currentPasswordInput, setCurrentPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [passwordChangeError, setPasswordChangeError] = useState('');
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  const handleUpdateAdminPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordChangeError('');

    if (newPasswordInput.length < 8) {
      setPasswordChangeError('New password must be at least 8 characters.');
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      setPasswordChangeError('New passwords do not match.');
      return;
    }

    setIsUpdatingPassword(true);
    const result = await updateAdminPassword(currentPasswordInput, newPasswordInput);
    setIsUpdatingPassword(false);

    if (!result.success) {
      setPasswordChangeError(result.error || 'Failed to update password.');
      return;
    }

    setCurrentPasswordInput('');
    setNewPasswordInput('');
    setConfirmPasswordInput('');
    setIsChangingPassword(false);
    addToast('Admin account password updated successfully!', 'success');
  };

  const handleCloudSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setCloudAuthError('');
    setIsCloudSigningIn(true);
    const result = await signInAdmin(adminEmailInput, adminPasswordInput);
    setIsCloudSigningIn(false);
    if (!result.success) {
      setCloudAuthError(result.error || 'Sign in failed.');
      return;
    }
    setCloudAuthed(true);
    setAdminPasswordInput('');
    addToast('Admin account verified. Loading store data…', 'success');
    refreshCloudData();
  };

  // Supabase Cloud Database Configuration State
  const [supabaseUrlInput, setSupabaseUrlInput] = useState(() => getSupabaseConfig().url);
  const [supabaseKeyInput, setSupabaseKeyInput] = useState(() => getSupabaseConfig().anonKey);
  const [isTestingCloud, setIsTestingCloud] = useState(false);
  const [cloudTestResult, setCloudTestResult] = useState<{ success: boolean; message: string } | null>(null);

  const handleTestCloudConnection = async () => {
    setIsTestingCloud(true);
    setCloudTestResult(null);
    const res = await testSupabaseConnection(supabaseUrlInput, supabaseKeyInput);
    setIsTestingCloud(false);
    setCloudTestResult(res);
    if (res.success) {
      addToast(res.message, 'success');
    } else {
      addToast(res.message, 'warning');
    }
  };

  const handleSaveCloudConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabaseUrlInput.trim() || !supabaseKeyInput.trim()) {
      addToast('Please enter both Supabase URL and Anon Key.', 'warning');
      return;
    }
    await connectCloudDatabase(supabaseUrlInput, supabaseKeyInput);
  };

  const handleDisconnectCloud = () => {
    disconnectCloudDatabase();
    setSupabaseUrlInput('');
    setSupabaseKeyInput('');
    setCloudTestResult(null);
  };

  // Handle PIN input
  const handlePinDigit = (digit: string) => {
    if (enteredPin.length < 4) {
      const next = enteredPin + digit;
      setEnteredPin(next);
      setPinError(false);
      if (next.length === 4) {
        verifyPin(next);
      }
    }
  };

  const handlePinBackspace = () => {
    setEnteredPin(prev => prev.slice(0, -1));
    setPinError(false);
  };

  const verifyPin = (pinToTest: string) => {
    if (!adminPin && /^\d{4}$/.test(pinToTest)) {
      // First-time local PIN setup when Supabase Auth is not configured
      setAdminPin(pinToTest);
      localStorage.setItem('dolyn_admin_pin', pinToTest);
      setIsAuthenticated(true);
      sessionStorage.setItem('dolyn_admin_auth', 'true');
      setEnteredPin('');
      setPinError(false);
      addToast('Local 4-digit PIN created and session unlocked.', 'success');
      return;
    }

    if (adminPin && pinToTest === adminPin) {
      setIsAuthenticated(true);
      sessionStorage.setItem('dolyn_admin_auth', 'true');
      setEnteredPin('');
      setPinError(false);
      addToast('Welcome Gwendolyn! Management session unlocked.', 'success');
    } else {
      setPinError(true);
      setEnteredPin('');
      addToast('Incorrect security PIN. Access denied.', 'warning');
    }
  };

  // Keyboard listener for typing PIN on desktop & physical keyboards
  useEffect(() => {
    if (isAuthenticated) return;

    // Focus input on mount so typing works immediately
    pinInputRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      // If typing inside an input/textarea other than the hidden pin input, ignore
      if (e.target instanceof HTMLInputElement && e.target !== pinInputRef.current) {
        if (e.target.type !== 'checkbox') return;
      }

      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        setEnteredPin(prev => {
          if (prev.length < 4) {
            const next = prev + e.key;
            setPinError(false);
            if (next.length === 4) {
              setTimeout(() => verifyPin(next), 20);
            }
            return next;
          }
          return prev;
        });
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        setEnteredPin(prev => prev.slice(0, -1));
        setPinError(false);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        setEnteredPin(curr => {
          if (curr.length === 4) {
            verifyPin(curr);
          }
          return curr;
        });
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setEnteredPin('');
        setPinError(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isAuthenticated, adminPin]);

  // Keep the Supabase Auth session in sync with the admin UI.
  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setCloudAuthed(true);
      setCloudAuthReady(true);
      return;
    }

    let active = true;
    getAdminSession().then(session => {
      if (!active) return;
      setCloudAuthed(Boolean(session));
      setCloudAdminEmail(session?.user?.email || '');
      setCloudAuthReady(true);
    });

    const unsubscribe = onAdminAuthChange(session => {
      if (!active) return;
      setCloudAuthed(Boolean(session));
      setCloudAdminEmail(session?.user?.email || '');
      setCloudAuthReady(true);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const handleLockPortal = () => {
    setIsAuthenticated(false);
    sessionStorage.removeItem('dolyn_admin_auth');
    localStorage.removeItem('dolyn_admin_auth');
    setEnteredPin('');
    if (isSupabaseConfigured()) {
      void signOutAdmin();
      setCloudAuthed(false);
    }
    addToast('Management session locked.', 'info');
  };

  const handleSaveNewPin = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPinInput.length !== 4 || !/^\d{4}$/.test(newPinInput)) {
      addToast('PIN must be exactly 4 digits.', 'warning');
      return;
    }
    setAdminPin(newPinInput);
    localStorage.setItem('dolyn_admin_pin', newPinInput);
    setIsChangingPin(false);
    setNewPinInput('');
    addToast('Manager security PIN updated successfully!', 'success');
  };

  // ==========================================
  // NAVIGATION & TAB STATE
  // ==========================================
  const [activeTab, setActiveTab] = useState<
    'overview' | 'products' | 'categories' | 'media' | 'orders' | 'coupons' | 'ai' | 'settings' | 'content'
  >('products');
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);

  // Site Content Editor State
  const [contentSubTab, setContentSubTab] = useState<'hero' | 'banners' | 'about' | 'contact'>('hero');
  const [draftContent, setDraftContent] = useState<SiteContent>(siteContent);
  const [isSavingContent, setIsSavingContent] = useState(false);

  useEffect(() => {
    setDraftContent(siteContent);
  }, [siteContent]);

  const handleSaveDraftContent = () => {
    setIsSavingContent(true);
    try {
      updateSiteContent(draftContent);
    } catch (err) {
      console.error('Failed to save site content:', err);
      addToast('Failed to save content. Please try again.', 'warning');
    } finally {
      setTimeout(() => {
        setIsSavingContent(false);
      }, 350);
    }
  };

  const handleResetDraftContent = () => {
    if (confirm('Are you sure you want to restore all website content, slides, banners, and contact info to original brand defaults?')) {
      setDraftContent(initialSiteContent);
      updateSiteContent(initialSiteContent);
      addToast('Website content restored to brand defaults', 'info');
    }
  };

  // Content CMS Direct Image Upload Handlers
  const handleHeroSlideUpload = async (file: File, slideIdx: number) => {
    const validation = validateImageFile(file);
    if (!validation.valid) {
      addToast(validation.error || 'Invalid image file', 'warning');
      return;
    }
    try {
      const compressed = await compressAndReadImage(file, 1600, 900, 0.85);
      setDraftContent(prev => {
        const slides = [...prev.heroSlides];
        slides[slideIdx] = { ...slides[slideIdx], image: compressed };
        return { ...prev, heroSlides: slides };
      });
      addMediaItem({
        title: `Hero Slide #${slideIdx + 1} Image`,
        category: 'Promotions & Banners',
        url: compressed,
        size: formatFileSize(file.size)
      });
      addToast(`Hero slide #${slideIdx + 1} photo uploaded & compressed!`, 'success');
    } catch (err) {
      console.error(err);
      addToast('Failed to process image upload', 'warning');
    }
  };

  const handleC4BannerUpload = async (file: File, bannerIdx: number) => {
    const validation = validateImageFile(file);
    if (!validation.valid) {
      addToast(validation.error || 'Invalid image file', 'warning');
      return;
    }
    try {
      const compressed = await compressAndReadImage(file, 900, 900, 0.85);
      setDraftContent(prev => {
        const banners = [...prev.c4Banners];
        banners[bannerIdx] = { ...banners[bannerIdx], image: compressed };
        return { ...prev, c4Banners: banners };
      });
      addMediaItem({
        title: `Campaign Banner #${bannerIdx + 1} Photo`,
        category: 'Promotions & Banners',
        url: compressed,
        size: formatFileSize(file.size)
      });
      addToast(`Campaign banner #${bannerIdx + 1} photo uploaded!`, 'success');
    } catch (err) {
      console.error(err);
      addToast('Failed to process image upload', 'warning');
    }
  };

  const handleC6BannerUpload = async (file: File) => {
    const validation = validateImageFile(file);
    if (!validation.valid) {
      addToast(validation.error || 'Invalid image file', 'warning');
      return;
    }
    try {
      const compressed = await compressAndReadImage(file, 1600, 600, 0.85);
      setDraftContent(prev => ({
        ...prev,
        c6Banner: { ...prev.c6Banner, image: compressed }
      }));
      addMediaItem({
        title: 'Wide Strip Banner Photo',
        category: 'Promotions & Banners',
        url: compressed,
        size: formatFileSize(file.size)
      });
      addToast('Wide strip banner photo uploaded!', 'success');
    } catch (err) {
      console.error(err);
      addToast('Failed to process image upload', 'warning');
    }
  };

  const handleC8BannerUpload = async (file: File, bannerIdx: number) => {
    const validation = validateImageFile(file);
    if (!validation.valid) {
      addToast(validation.error || 'Invalid image file', 'warning');
      return;
    }
    try {
      const compressed = await compressAndReadImage(file, 900, 900, 0.85);
      setDraftContent(prev => {
        const banners = [...prev.c8Banners];
        banners[bannerIdx] = { ...banners[bannerIdx], image: compressed };
        return { ...prev, c8Banners: banners };
      });
      addMediaItem({
        title: `Highlight Card #${bannerIdx + 1} Photo`,
        category: 'Promotions & Banners',
        url: compressed,
        size: formatFileSize(file.size)
      });
      addToast(`Highlight card #${bannerIdx + 1} photo uploaded!`, 'success');
    } catch (err) {
      console.error(err);
      addToast('Failed to process image upload', 'warning');
    }
  };

  // Live Accra GMT Clock
  const [currentTime, setCurrentTime] = useState<string>('');
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString('en-GB', {
          timeZone: 'Africa/Accra',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit'
        })
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  // ==========================================
  // 1. CATEGORIES MANAGEMENT STATE
  // ==========================================
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [catFormTitle, setCatFormTitle] = useState('');
  const [catFormIcon, setCatFormIcon] = useState('https://images.unsplash.com/photo-1556228720-195a672e8a03?w=300&auto=format&fit=crop&q=80');
  const [catFormDesc, setCatFormDesc] = useState('');
  const [isUploadingCatIcon, setIsUploadingCatIcon] = useState(false);
  const catFileInputRef = useRef<HTMLInputElement>(null);

  // ==========================================
  // 2. PRODUCTS MANAGEMENT STATE
  // ==========================================
  const [productSearch, setProductSearch] = useState('');
  const [productCategoryFilter, setProductCategoryFilter] = useState('All');
  const [productStockFilter, setProductStockFilter] = useState<'all' | 'in_stock' | 'low_stock' | 'out_of_stock' | 'flash_deals'>('all');
  const [productViewMode, setProductViewMode] = useState<'grid' | 'table'>('grid');
  const [openActionMenuId, setOpenActionMenuId] = useState<number | null>(null);
  const [productTablePage, setProductTablePage] = useState(1);
  const PRODUCTS_PER_PAGE = 20;

  // Product modal (Add or Edit)
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<number | null>(null);

  // Product form fields
  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] = useState('Shea Butter & Cosmetics');
  const [formPrice, setFormPrice] = useState('45.00');
  const [formOriginalPrice, setFormOriginalPrice] = useState('');
  const [formStock, setFormStock] = useState('30');
  const [formImage, setFormImage] = useState('https://images.unsplash.com/photo-1556228720-195a672e8a03?w=800&auto=format&fit=crop&q=80');
  const [formDescription, setFormDescription] = useState('');
  const [formSku, setFormSku] = useState('');
  const [formIsPreOrder, setFormIsPreOrder] = useState(false);
  const [formIsDrug, setFormIsDrug] = useState(false);
  const [formDosage, setFormDosage] = useState('');
  const [formBadges, setFormBadges] = useState<string[]>(['Popular']);

  // Flash Deal form fields
  const [formIsFlashSale, setFormIsFlashSale] = useState(false);
  const [formFlashStartDate, setFormFlashStartDate] = useState('');
  const [formFlashStartTime, setFormFlashStartTime] = useState('00:00');
  const [formFlashEndDate, setFormFlashEndDate] = useState('');
  const [formFlashEndTime, setFormFlashEndTime] = useState('23:59');

  // In-form image picker modal
  const [isImagePickerOpen, setIsImagePickerOpen] = useState(false);
  const [isUploadingInForm, setIsUploadingInForm] = useState(false);
  const formFileInputRef = useRef<HTMLInputElement>(null);

  // ==========================================
  // 3. MEDIA & CATEGORY PICTURES STATE
  // ==========================================
  const [selectedMediaCategory, setSelectedMediaCategory] = useState<string>('All');
  const [mediaSearch, setMediaSearch] = useState('');
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [uploadTargetCategory, setUploadTargetCategory] = useState<string>('Shea Butter & Cosmetics');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadPreview, setUploadPreview] = useState<string | null>(null);
  const [uploadFileSize, setUploadFileSize] = useState<string>('');
  const mediaFileInputRef = useRef<HTMLInputElement>(null);
  const [previewLightboxImage, setPreviewLightboxImage] = useState<MediaItem | null>(null);

  // ==========================================
  // 4. ORDERS & DISPATCH WAYBILL STATE
  // ==========================================
  const [orderStatusFilter, setOrderStatusFilter] = useState('All');
  const [orderSearch, setOrderSearch] = useState('');
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [activeDispatchOrder, setActiveDispatchOrder] = useState<Order | null>(null);

  // ==========================================
  // 5. COUPONS STATE
  // ==========================================
  const [isAddingCoupon, setIsAddingCoupon] = useState(false);
  const [newCouponCode, setNewCouponCode] = useState('');
  const [newCouponPercent, setNewCouponPercent] = useState('15');
  const [newCouponDesc, setNewCouponDesc] = useState('');

  // ==========================================
  // 6. AI REPORT STATE
  // ==========================================
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiReport, setAiReport] = useState<string>('');

  // ==========================================
  // 7. BACKUP & RESTORE FILE INPUT
  // ==========================================
  const backupFileInputRef = useRef<HTMLInputElement>(null);

  // ==========================================
  // CALCULATIONS & METRICS
  // ==========================================
  const totalRevenue = useMemo(() => orders.reduce((sum, o) => sum + (o.total || 0), 0), [orders]);
  const pendingOrders = useMemo(() => orders.filter(o => o.status !== 'Delivered').length, [orders]);
  const momoOrders = useMemo(
    () => orders.filter(o => o.paymentMethod.includes('MoMo') || o.paymentMethod.includes('Telecel') || o.paymentMethod.includes('AT')).length,
    [orders]
  );
  const cardOrders = useMemo(() => orders.filter(o => o.paymentMethod.includes('Card')).length, [orders]);
  const lowStockCount = useMemo(() => productList.filter(p => (p.stockCount ?? 20) <= 10).length, [productList]);

  const categoryNames = useMemo(() => categories.map(c => c.title), [categories]);

  // Sales by category breakdown
  const categorySalesStats = useMemo(() => {
    const stats: Record<string, { totalRevenue: number; count: number }> = {};
    categoryNames.forEach(c => {
      stats[c] = { totalRevenue: 0, count: 0 };
    });

    orders.forEach(order => {
      order.items.forEach(item => {
        const cat = item.product.category || 'Shea Butter & Cosmetics';
        if (!stats[cat]) stats[cat] = { totalRevenue: 0, count: 0 };
        const price = item.product.numericPrice || 45;
        stats[cat].totalRevenue += price * item.quantity;
        stats[cat].count += item.quantity;
      });
    });

    return stats;
  }, [orders, categoryNames]);

  // Top 5 Best-Selling Products Leaderboard
  const topProductsLeaderboard = useMemo(() => {
    const productSalesMap: Record<number, { product: Product; unitsSold: number; revenue: number }> = {};

    orders.forEach(order => {
      order.items.forEach(item => {
        const pId = item.product.id;
        if (!productSalesMap[pId]) {
          productSalesMap[pId] = { product: item.product, unitsSold: 0, revenue: 0 };
        }
        const unitPrice = item.product.numericPrice || 45;

        productSalesMap[pId].unitsSold += item.quantity;
        productSalesMap[pId].revenue += unitPrice * item.quantity;
      });
    });

    return Object.values(productSalesMap)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }, [orders]);

  // Filtered products
  const filteredProducts = useMemo(() => {
    return productList.filter(p => {
      const matchesSearch =
        p.title.toLowerCase().includes(productSearch.toLowerCase()) ||
        (p.sku && p.sku.toLowerCase().includes(productSearch.toLowerCase())) ||
        p.category.toLowerCase().includes(productSearch.toLowerCase());

      const matchesCategory = productCategoryFilter === 'All' || p.category === productCategoryFilter;

      const stock = p.stockCount ?? 20;
      let matchesStock = true;
      if (productStockFilter === 'in_stock') matchesStock = stock > 10;
      else if (productStockFilter === 'low_stock') matchesStock = stock > 0 && stock <= 10;
      else if (productStockFilter === 'out_of_stock') matchesStock = stock === 0;
      else if (productStockFilter === 'flash_deals') matchesStock = !!p.isFlashSale;

      return matchesSearch && matchesCategory && matchesStock;
    });
  }, [productList, productSearch, productCategoryFilter, productStockFilter]);

  const productTotalPages = Math.max(1, Math.ceil(filteredProducts.length / PRODUCTS_PER_PAGE));
  const paginatedProducts = useMemo(() => {
    const start = (productTablePage - 1) * PRODUCTS_PER_PAGE;
    return filteredProducts.slice(start, start + PRODUCTS_PER_PAGE);
  }, [filteredProducts, productTablePage]);

  useEffect(() => {
    setProductTablePage(1);
  }, [productSearch, productCategoryFilter, productStockFilter]);

  useEffect(() => {
    if (productTablePage > productTotalPages) {
      setProductTablePage(productTotalPages);
    }
  }, [productTablePage, productTotalPages]);

  // Filtered media items
  const filteredMedia = useMemo(() => {
    return mediaItems.filter(m => {
      const matchesCategory = selectedMediaCategory === 'All' || m.category === selectedMediaCategory;
      const matchesSearch =
        m.title.toLowerCase().includes(mediaSearch.toLowerCase()) ||
        m.category.toLowerCase().includes(mediaSearch.toLowerCase());
      return matchesCategory && matchesSearch;
    });
  }, [mediaItems, selectedMediaCategory, mediaSearch]);

  // Filtered orders
  const filteredOrders = useMemo(() => {
    return orders.filter(o => {
      const matchesStatus = orderStatusFilter === 'All' || o.status === orderStatusFilter;
      const matchesSearch =
        o.id.toLowerCase().includes(orderSearch.toLowerCase()) ||
        o.customerName.toLowerCase().includes(orderSearch.toLowerCase()) ||
        o.customerPhone.includes(orderSearch) ||
        o.deliveryRegion.toLowerCase().includes(orderSearch.toLowerCase());
      return matchesStatus && matchesSearch;
    });
  }, [orders, orderStatusFilter, orderSearch]);

  // ==========================================
  // HANDLERS: PRODUCTS
  // ==========================================
  const handleOpenAddModal = (prefillImage?: string, prefillCategory?: string) => {
    setEditingProductId(null);
    setFormTitle('');
    setFormCategory(prefillCategory || 'Shea Butter & Cosmetics');
    setFormPrice('45.00');
    setFormOriginalPrice('');
    setFormStock('30');
    setFormImage(
      prefillImage ||
      'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=800&auto=format&fit=crop&q=80'
    );
    setFormDescription('');
    setFormSku(`DOLYN-${Math.floor(1000 + Math.random() * 9000)}`);
    setFormIsPreOrder(false);
    setFormIsDrug(false);
    setFormDosage('');
    setFormBadges(['New']);
    setFormIsFlashSale(false);
    setFormFlashStartDate(new Date().toISOString().split('T')[0]);
    setFormFlashStartTime('00:00');
    setFormFlashEndDate(new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0]);
    setFormFlashEndTime('23:59');
    setIsProductModalOpen(true);
  };

  const handleOpenEditModal = (p: Product) => {
    setEditingProductId(p.id);
    setFormTitle(p.title);
    setFormCategory(p.category);
    setFormPrice(p.numericPrice ? p.numericPrice.toFixed(2) : p.price.replace(/[^\d.]/g, '') || '45.00');
    setFormOriginalPrice(p.originalPrice ? p.originalPrice.replace(/[^\d.]/g, '') : '');
    setFormStock(String(p.stockCount ?? 20));
    setFormImage(p.image);
    setFormDescription(p.description || '');
    setFormSku(p.sku || `DOLYN-PR-${p.id}`);
    setFormIsPreOrder(!!p.isPreOrder);
    setFormIsDrug(!!p.isDrugOrHealthcare);
    setFormDosage(p.dosageOrUsage || '');
    setFormBadges(p.badges || ['Popular']);
    setFormIsFlashSale(!!p.isFlashSale);
    setFormFlashStartDate(p.flashSaleStartDate || new Date().toISOString().split('T')[0]);
    setFormFlashStartTime(p.flashSaleStartTime || '00:00');
    setFormFlashEndDate(p.flashSaleEndDate || new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0]);
    setFormFlashEndTime(p.flashSaleEndTime || '23:59');
    setIsProductModalOpen(true);
  };

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    const numPrice = parseFloat(formPrice) || 45.0;
    const numStock = parseInt(formStock) || 20;

    const updatedBadges = [...formBadges];
    if (formIsFlashSale && !updatedBadges.includes('Flash Deal')) {
      updatedBadges.push('Flash Deal');
    } else if (!formIsFlashSale) {
      const bIdx = updatedBadges.indexOf('Flash Deal');
      if (bIdx !== -1) updatedBadges.splice(bIdx, 1);
    }

    const productPayload: Partial<Product> = {
      title: formTitle.trim() || 'Custom Product Offering',
      category: formCategory,
      price: `GH₵ ${numPrice.toFixed(2)}`,
      numericPrice: numPrice,
      originalPrice: formOriginalPrice ? `GH₵ ${parseFloat(formOriginalPrice).toFixed(2)}` : null,
      stockCount: numStock,
      inStock: numStock > 0,
      image: formImage,
      description: formDescription.trim(),
      sku: formSku || `DOLYN-${Math.floor(1000 + Math.random() * 9000)}`,
      isPreOrder: formIsPreOrder,
      isDrugOrHealthcare: formIsDrug,
      dosageOrUsage: formIsDrug ? formDosage : undefined,
      isFlashSale: formIsFlashSale,
      flashSaleStartDate: formIsFlashSale ? formFlashStartDate : undefined,
      flashSaleStartTime: formIsFlashSale ? formFlashStartTime : undefined,
      flashSaleEndDate: formIsFlashSale ? formFlashEndDate : undefined,
      flashSaleEndTime: formIsFlashSale ? formFlashEndTime : undefined,
      badges: updatedBadges
    };

    if (editingProductId) {
      updateProduct(editingProductId, productPayload);
    } else {
      addProduct(productPayload);
    }

    setIsProductModalOpen(false);
  };

  const handleToggleFlashSale = (p: Product) => {
    const nextStatus = !p.isFlashSale;
    const badges = [...(p.badges || [])];
    if (nextStatus && !badges.includes('Flash Deal')) {
      badges.push('Flash Deal');
    } else if (!nextStatus) {
      const idx = badges.indexOf('Flash Deal');
      if (idx !== -1) badges.splice(idx, 1);
    }

    updateProduct(p.id, {
      isFlashSale: nextStatus,
      flashSaleStartDate: nextStatus ? (p.flashSaleStartDate || new Date().toISOString().split('T')[0]) : undefined,
      flashSaleStartTime: nextStatus ? (p.flashSaleStartTime || '00:00') : undefined,
      flashSaleEndDate: nextStatus ? (p.flashSaleEndDate || new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0]) : undefined,
      flashSaleEndTime: nextStatus ? (p.flashSaleEndTime || '23:59') : undefined,
      badges
    });

    if (nextStatus) {
      addToast(`Moved "${p.title}" into Flash Deals!`, 'success');
    } else {
      addToast(`Removed "${p.title}" from Flash Deals.`, 'info');
    }
  };

  const handleDuplicateProduct = (p: Product) => {
    const duplicated: Partial<Product> = {
      ...p,
      title: `${p.title} (Copy)`,
      sku: `DOLYN-CP-${Math.floor(1000 + Math.random() * 9000)}`,
      stockCount: 20
    };
    delete (duplicated as any).id;
    addProduct(duplicated);
    addToast(`Duplicated "${p.title}"`, 'info');
  };

  // ==========================================
  // HANDLERS: CATEGORIES
  // ==========================================
  const handleOpenAddCategory = () => {
    setEditingCategoryId(null);
    setCatFormTitle('');
    setCatFormIcon('https://images.unsplash.com/photo-1556228720-195a672e8a03?w=300&auto=format&fit=crop&q=80');
    setCatFormDesc('');
    setIsCategoryModalOpen(true);
  };

  const handleOpenEditCategory = (cat: Category) => {
    setEditingCategoryId(cat.id);
    setCatFormTitle(cat.title);
    setCatFormIcon(cat.icon);
    setCatFormDesc(cat.description || '');
    setIsCategoryModalOpen(true);
  };

  const handleSaveCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!catFormTitle.trim()) return;

    if (editingCategoryId) {
      updateCategory(editingCategoryId, {
        title: catFormTitle.trim(),
        icon: catFormIcon,
        description: catFormDesc.trim()
      });
    } else {
      addCategory({
        title: catFormTitle.trim(),
        icon: catFormIcon,
        description: catFormDesc.trim()
      });
    }
    setIsCategoryModalOpen(false);
  };

  const handleCatIconUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = validateImageFile(file);
    if (!validation.valid) {
      addToast(validation.error || 'Invalid file', 'warning');
      return;
    }

    setIsUploadingCatIcon(true);
    try {
      const compressedDataUrl = await compressAndReadImage(file, 600, 600, 0.85);
      setCatFormIcon(compressedDataUrl);
      addToast('Category cover photo uploaded & compressed!', 'success');
    } catch {
      addToast('Failed to process image upload', 'warning');
    } finally {
      setIsUploadingCatIcon(false);
      if (catFileInputRef.current) catFileInputRef.current.value = '';
    }
  };

  // Quick file upload inside product form
  const handleProductFormImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = validateImageFile(file);
    if (!validation.valid) {
      addToast(validation.error || 'Invalid file', 'warning');
      return;
    }

    setIsUploadingInForm(true);
    try {
      const compressedDataUrl = await compressAndReadImage(file, 900, 900, 0.85);
      setFormImage(compressedDataUrl);

      // Automatically add to category media library
      addMediaItem({
        title: formTitle ? `${formTitle} Photo` : file.name.replace(/\.[^/.]+$/, ''),
        category: formCategory,
        url: compressedDataUrl,
        size: formatFileSize(file.size)
      });

      addToast('Picture compressed & saved to Category Media Vault!', 'success');
    } catch (err) {
      console.error(err);
      addToast('Failed to process picture upload.', 'warning');
    } finally {
      setIsUploadingInForm(false);
      if (formFileInputRef.current) formFileInputRef.current.value = '';
    }
  };

  // ==========================================
  // HANDLERS: MEDIA LIBRARY
  // ==========================================
  const handleMediaFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = validateImageFile(file);
    if (!validation.valid) {
      addToast(validation.error || 'Invalid file', 'warning');
      return;
    }

    setIsUploadingMedia(true);
    try {
      const compressedDataUrl = await compressAndReadImage(file, 1000, 1000, 0.85);
      setUploadPreview(compressedDataUrl);
      setUploadFileSize(formatFileSize(file.size));
      if (!uploadTitle) {
        setUploadTitle(file.name.replace(/\.[^/.]+$/, ''));
      }
    } catch (err) {
      console.error(err);
      addToast('Error previewing picture.', 'warning');
    } finally {
      setIsUploadingMedia(false);
    }
  };

  const handleConfirmMediaUpload = () => {
    if (!uploadPreview) {
      addToast('Please select a photo first.', 'warning');
      return;
    }

    addMediaItem({
      title: uploadTitle.trim() || `${uploadTargetCategory} Photo`,
      category: uploadTargetCategory,
      url: uploadPreview,
      size: uploadFileSize || '65 KB'
    });

    setUploadPreview(null);
    setUploadTitle('');
    setUploadFileSize('');
    if (mediaFileInputRef.current) mediaFileInputRef.current.value = '';
    addToast(`Added picture to ${uploadTargetCategory}!`, 'success');
  };

  const handleCopyUrl = (url: string) => {
    navigator.clipboard?.writeText(url);
    addToast('Picture URL copied to clipboard!', 'info');
  };

  // ==========================================
  // HANDLERS: BATCH ORDER ACTIONS
  // ==========================================
  const toggleSelectOrder = (id: string) => {
    setSelectedOrderIds(prev => (prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]));
  };

  const toggleSelectAllOrders = () => {
    if (selectedOrderIds.length === filteredOrders.length) {
      setSelectedOrderIds([]);
    } else {
      setSelectedOrderIds(filteredOrders.map(o => o.id));
    }
  };

  const handleBatchUpdateStatus = (newStatus: Order['status']) => {
    selectedOrderIds.forEach(id => updateOrderStatus(id, newStatus));
    addToast(`Updated ${selectedOrderIds.length} orders to: ${newStatus}`, 'success');
    setSelectedOrderIds([]);
  };

  // ==========================================
  // HANDLERS: DISPATCH WAYBILL COPY
  // ==========================================
  const handleCopyWaybillForRider = (order: Order) => {
    const itemsText = order.items
      .map(i => `• ${i.quantity}x ${i.product.title}`)
      .join('\n');

    const message = `🚚 *PACKED BY DOLYN — COURIER DISPATCH MANIFEST*
*Tracking ID:* ${order.id}
*Delivery Zone:* ${order.deliveryRegion}
*Delivery Type:* ${order.deliveryType}

*RECIPIENT DETAILS:*
*Name:* ${order.customerName}
*Phone:* ${order.customerPhone}
*Address / Landmark:* ${order.deliveryAddress}

*PACKAGE ITEMS:*
${itemsText}
${order.customNotes ? `*Special Note:* "${order.customNotes}"\n` : ''}
*PAYMENT STATUS:* ${order.paymentMethod} (PAID IN FULL — DO NOT COLLECT CASH)
*Total Value:* GH₵ ${order.total.toFixed(2)}

*SENDER:* ${siteContent.contact.primaryContactName} • Packed by Dolyn • Tel: ${siteContent.contact.phone} (${siteContent.contact.addressShort || 'Accra Hub'})`;

    navigator.clipboard?.writeText(message);
    addToast('Dispatch Rider manifest copied to clipboard!', 'success');
  };

  // ==========================================
  // HANDLERS: COUPONS
  // ==========================================
  const handleCreateCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCouponCode.trim()) return;
    addCoupon({
      code: newCouponCode,
      discountPercent: parseInt(newCouponPercent) || 10,
      description: newCouponDesc.trim() || 'Store promotional code',
      isActive: true
    });
    setNewCouponCode('');
    setNewCouponDesc('');
    setIsAddingCoupon(false);
  };

  // ==========================================
  // HANDLERS: BACKUP & RESTORE
  // ==========================================
  const handleRestoreFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const data = await parseStoreBackupFile(file);
      if (confirm(`Restore store data from "${file.name}"? This will sync your products, media library, and orders.`)) {
        restoreStoreData(data);
      }
    } catch (err: any) {
      addToast(err.message || 'Failed to parse backup file.', 'warning');
    } finally {
      if (backupFileInputRef.current) backupFileInputRef.current.value = '';
    }
  };

  // ==========================================
  // HANDLERS: AI REPORT
  // ==========================================
  const handleGenerateAiReport = async () => {
    setIsGeneratingAi(true);
    setAiReport('');
    try {
      const accessToken = await getAdminAccessToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (accessToken) {
        headers['Authorization'] = `Bearer ${accessToken}`;
      }

      const response = await fetch('/api/ai-report', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          orders,
          products: productList,
          period: 'today'
        })
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => null);
        throw new Error(errBody?.error || 'Failed to generate report');
      }

      const data = await response.json();
      setAiReport(data.summary || data.fallback || 'Report generated successfully.');
      addToast('Executive AI report created!', 'success');
    } catch (err: any) {
      console.error(err);
      setAiReport(
        `📊 Executive Daily Briefing for Packed by Dolyn\nGenerated for: Gwendolyn Barnie Boahen (Business Owner)\n\n• Sales & Revenue: Total order volume GH₵ ${totalRevenue.toFixed(2)} across ${orders.length} orders.\n• Order Fulfillment: ${pendingOrders} dispatch(es) pending delivery in Greater Accra and courier parcels.\n• Payment Breakdown: ${momoOrders} via Mobile Money (MTN MoMo/Telecel/AT Money) and ${cardOrders} via Paystack cards.\n• Low Stock Alert: Monitor inventory of Whipped Shea Butter (250g) and Vitamin C 1000mg Effervescent.\n• Action Recommendations:\n  1. Confirm dispatch rider pickups for Accra East Legon & Airport City deliveries.\n  2. Follow up on pre-orders for luxury wedding gift hampers.\n  3. Verify packaging supplies.`
      );
      addToast('Generated fallback business summary', 'info');
    } finally {
      setIsGeneratingAi(false);
    }
  };

  // =========================================================================
  // CLOUD ADMIN SIGN-IN (Supabase Auth) — primary gate when Supabase is configured
  // =========================================================================
  if (isSupabaseConfigured() && !cloudAuthed) {
    if (!cloudAuthReady) {
      return (
        <div className="min-h-screen bg-[#0C0418] text-white flex items-center justify-center">
          <div className="w-8 h-8 border-2 border-white border-t-transparent rounded-full animate-spin" />
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-[#0C0418] text-white flex flex-col font-['Rubik',sans-serif] relative overflow-hidden">
        <div className="absolute -top-32 -left-32 w-96 h-96 bg-purple-700/25 rounded-full blur-[130px] pointer-events-none" />
        <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-amber-500/15 rounded-full blur-[140px] pointer-events-none" />

        <header className="p-6 flex items-center justify-between text-xs text-slate-400 relative z-10 max-w-5xl mx-auto w-full">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="font-bold tracking-wider text-slate-300 uppercase text-[10.5px]">
              Packed by Dolyn Enterprise Portal
            </span>
          </div>
          <button
            onClick={onExit}
            className="flex items-center gap-1.5 hover:text-white transition-colors cursor-pointer text-slate-300 font-semibold"
          >
            <span>Exit to Storefront</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center p-4 relative z-10">
          <form
            onSubmit={handleCloudSignIn}
            className="w-full max-w-sm bg-white/5 border border-white/10 rounded-3xl p-7 sm:p-8 space-y-5 shadow-2xl backdrop-blur"
          >
            <div className="space-y-1 text-center">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-purple-600/30 border border-purple-400/30 flex items-center justify-center">
                <Lock className="w-6 h-6 text-purple-200" />
              </div>
              <h1 className="text-lg font-black tracking-tight pt-2">Secure Admin Sign-In</h1>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Sign in with the owner Supabase account to manage the store. Customer orders and
                catalog edits are protected by database-level security.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">Email</label>
                <input
                  type="email"
                  required
                  autoComplete="username"
                  value={adminEmailInput}
                  onChange={e => setAdminEmailInput(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-900/70 border border-white/10 focus:outline-none focus:border-purple-400 text-sm text-white"
                  placeholder="owner@packedbydolyn.com"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">Password</label>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={adminPasswordInput}
                  onChange={e => setAdminPasswordInput(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-900/70 border border-white/10 focus:outline-none focus:border-purple-400 text-sm text-white"
                  placeholder="••••••••"
                />
              </div>
            </div>

            {cloudAuthError && (
              <p className="text-[11px] text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
                {cloudAuthError}
              </p>
            )}

            <button
              type="submit"
              disabled={isCloudSigningIn}
              className="w-full py-3 bg-gradient-to-r from-purple-600 to-purple-800 hover:from-purple-500 hover:to-purple-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-60"
            >
              {isCloudSigningIn ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Verifying…</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4 text-emerald-300" />
                  <span>Unlock Admin Dashboard</span>
                </>
              )}
            </button>

            <p className="text-[10px] text-center text-slate-500">
              No account yet? Create the owner user in Supabase → Authentication → Users, then
              disable public sign-ups.
            </p>
          </form>
        </main>
      </div>
    );
  }

  // =========================================================================
  // RENDER: LOCAL PIN LOCK SCREEN (ONLY WHEN SUPABASE IS NOT CONFIGURED)
  // =========================================================================
  if (!isSupabaseConfigured() && !isAuthenticated) {
    return (
      <div className="min-h-screen bg-[#0C0418] text-white flex flex-col justify-between font-['Rubik',sans-serif] relative overflow-hidden select-none">
        {/* Ambient atmospheric glows */}
        <div className="absolute -top-32 -left-32 w-96 h-96 bg-purple-700/25 rounded-full blur-[130px] pointer-events-none" />
        <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-amber-500/15 rounded-full blur-[140px] pointer-events-none" />

        {/* Top bar info */}
        <header className="p-6 flex items-center justify-between text-xs text-slate-400 relative z-10 max-w-5xl mx-auto w-full">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="font-bold tracking-wider text-slate-300 uppercase text-[10.5px]">
              Packed by Dolyn Enterprise Portal
            </span>
          </div>
          <button
            onClick={onExit}
            className="flex items-center gap-1.5 hover:text-white transition-colors cursor-pointer text-slate-300 font-semibold"
          >
            <span>Exit to Storefront</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </header>

        {/* Center Keypad Vault */}
        <main
          className="flex-1 flex items-center justify-center p-4 relative z-10"
          onClick={() => pinInputRef.current?.focus()}
        >
          <div className="max-w-sm w-full bg-slate-900/60 backdrop-blur-2xl border border-white/10 rounded-3xl p-7 shadow-2xl space-y-6 text-center ring-1 ring-white/5 relative">
            {/* Hidden Input for direct typing & mobile keyboards */}
            <input
              ref={pinInputRef}
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={4}
              value={enteredPin}
              onChange={e => {
                const val = e.target.value.replace(/\D/g, '').slice(0, 4);
                setEnteredPin(val);
                setPinError(false);
                if (val.length === 4) {
                  verifyPin(val);
                }
              }}
              className="sr-only"
              aria-label="Enter 4-digit Management PIN"
              autoFocus
            />

            {/* Crown Shield Header with Official White Logo */}
            <div className="flex flex-col items-center justify-center mb-3">
              <img
                src={logoWhite}
                alt="Packed by Dolyn Official Logo"
                className="h-28 sm:h-32 md:h-36 w-auto object-contain drop-shadow-lg"
              />
            </div>

            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-amber-300/90 bg-amber-400/10 px-3 py-1 rounded-full border border-amber-400/20">
                {adminPin ? 'Local Offline Lock' : 'Create Local 4-Digit PIN'}
              </span>
              <p className="text-xs text-slate-400 mt-2">
                {adminPin ? (
                  <>Authorized Executive: <strong className="text-slate-200">Gwendolyn Barnie Boahen</strong></>
                ) : (
                  'Enter any 4 digits to set your local PIN (configure Supabase Auth for production).'
                )}
              </p>
            </div>

            {/* Masked PIN Indicators */}
            <div className="py-1">
              <div
                className={`flex justify-center items-center gap-3.5 ${pinError ? 'animate-bounce' : ''
                  }`}
              >
                {[0, 1, 2, 3].map(idx => (
                  <div
                    key={idx}
                    className={`w-4 h-4 rounded-full border-2 transition-all duration-200 ${enteredPin.length > idx
                      ? 'bg-amber-400 border-amber-300 scale-125 shadow-lg shadow-amber-400/60'
                      : 'border-slate-700 bg-slate-800/80'
                      }`}
                  />
                ))}
              </div>
              {pinError && (
                <span className="text-rose-400 text-xs font-bold block mt-3 animate-fade-in">
                  Incorrect security PIN. Access denied.
                </span>
              )}
            </div>

            {/* Numeric Tactile Keypad */}
            <div className="grid grid-cols-3 gap-2.5 max-w-xs mx-auto pt-1">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(num => (
                <button
                  key={num}
                  type="button"
                  onClick={() => handlePinDigit(num)}
                  className="h-13 bg-white/5 hover:bg-white/15 active:scale-95 text-white font-bold text-lg rounded-2xl transition-all border border-white/5 hover:border-amber-400/30 flex items-center justify-center cursor-pointer shadow-xs"
                >
                  {num}
                </button>
              ))}
              <button
                type="button"
                onClick={handlePinBackspace}
                className="h-13 bg-white/5 hover:bg-white/10 active:scale-95 text-slate-300 font-bold text-xs rounded-2xl transition-all border border-white/5 flex items-center justify-center cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => handlePinDigit('0')}
                className="h-13 bg-white/5 hover:bg-white/15 active:scale-95 text-white font-bold text-lg rounded-2xl transition-all border border-white/5 hover:border-amber-400/30 flex items-center justify-center cursor-pointer shadow-xs"
              >
                0
              </button>
              <button
                type="button"
                onClick={() => verifyPin(enteredPin)}
                className="h-13 bg-gradient-to-tr from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 active:scale-95 text-slate-950 font-black text-xs rounded-2xl transition-all shadow-md shadow-amber-500/20 flex items-center justify-center cursor-pointer"
              >
                Unlock
              </button>
            </div>

            <div className="pt-3 border-t border-white/5 flex items-center justify-between text-[11px] text-slate-500">
              <span>Security Hub: <strong>Accra, Ghana</strong></span>
              <span>Session: <strong>Tab-Only</strong></span>
            </div>
          </div>
        </main>

        {/* Footer info */}
        <footer className="p-4 text-center text-[11px] text-slate-600 relative z-10">
          Packed by Dolyn E-Commerce Management Platform • Local Mode
        </footer>
      </div>
    );
  }

  // =========================================================================
  // =========================================================================
  // =========================================================================
  // MAIN ADMIN DASHBOARD (AUTHENTICATED EXECUTIVE WORKSPACE)
  // =========================================================================
  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans flex flex-col antialiased">
      {/* =========================================================================
          TOP EXECUTIVE COMMAND BAR (STICKY)
         ========================================================================= */}
      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-slate-200/80 shadow-2xs">
        <div className="max-w-[1560px] mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-3 sm:gap-4">
          {/* Left: Mobile Nav Toggle + Brand Identity */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setIsMobileNavOpen(!isMobileNavOpen)}
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              aria-label="Toggle navigation"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 min-w-0">
              <img src={logo} alt="Packed by Dolyn Logo" className="h-10 sm:h-12 w-auto object-contain shrink-0" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900 text-sm hidden sm:inline">Packed by Dolyn</span>
                  <span className="inline-flex items-center text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200/80 shrink-0">
                    Admin Portal
                  </span>
                </div>
                <div className="hidden sm:flex items-center gap-2 mt-0.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0 ring-2 ring-emerald-100" />
                  <span className="text-xs font-medium text-slate-500 truncate">
                    Live Storefront • Accra: <strong className="text-slate-700 font-semibold">{currentTime || 'GMT'}</strong>
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Quick Action CTAs */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => handleOpenAddModal()}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-medium rounded-xl text-xs shadow-xs hover:shadow transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              <span className="hidden sm:inline">Add Product</span>
              <span className="sm:hidden font-medium">Add</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('media');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="hidden md:flex px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-medium transition-all items-center gap-1.5 cursor-pointer active:scale-95"
              title="Upload picture to Category Media Vault"
            >
              <Upload className="w-3.5 h-3.5 text-slate-500" />
              <span>Upload Photo</span>
            </button>

            <button
              onClick={onExit}
              className="px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
              title="View live customer storefront"
            >
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-500" />
              <span className="hidden sm:inline">View Store</span>
            </button>

            <button
              onClick={handleLockPortal}
              className="px-2.5 py-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 text-xs font-medium border border-transparent hover:border-rose-200"
              title="Sign Out & Lock Admin Session"
            >
              <Lock className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>

            {/* Profile Pill */}
            <div className="hidden lg:flex items-center gap-2 pl-2 border-l border-slate-200 text-xs">
              <div className="w-8 h-8 rounded-full bg-slate-900 text-white font-semibold flex items-center justify-center text-xs shadow-xs">
                GB
              </div>
              <div className="text-left">
                <span className="font-semibold text-slate-900 block leading-tight text-xs">Gwendolyn B.</span>
                <span className="text-[10px] text-slate-500 block leading-tight">Director</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* =========================================================================
          WORKSPACE DUAL-PANEL LAYOUT
         ========================================================================= */}
      <div className="max-w-[1560px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex-1 w-full flex flex-col lg:flex-row gap-8">
        {/* Mobile Navigation Backdrop */}
        {isMobileNavOpen && (
          <div
            className="fixed inset-0 bg-slate-950/40 z-45 lg:hidden backdrop-blur-xs transition-opacity animate-fade-in"
            onClick={() => setIsMobileNavOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* ==========================================
            DESKTOP & OFF-CANVAS SIDEBAR NAVIGATION
           ========================================== */}
        <aside
          className={`lg:w-64 shrink-0 fixed lg:static inset-y-0 left-0 z-50 lg:z-auto bg-white lg:bg-transparent border-r lg:border-none border-slate-200 p-4 lg:p-0 w-72 transition-transform duration-300 lg:translate-x-0 ${
            isMobileNavOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:translate-x-0'
          }`}
        >
          {/* Mobile close button */}
          <div className="flex items-center justify-between lg:hidden pb-4 mb-3 border-b border-slate-100">
            <span className="font-semibold text-sm text-slate-900">Navigation</span>
            <button
              onClick={() => setIsMobileNavOpen(false)}
              className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer rounded-lg hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-3 space-y-4 lg:sticky lg:top-24">
            {/* Nav Group 1: Core Operations */}
            <div className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-3">
                Operations
              </span>

              <button
                onClick={() => {
                  setActiveTab('overview');
                  setIsMobileNavOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                  activeTab === 'overview'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <BarChart3 className={`w-4 h-4 ${activeTab === 'overview' ? 'text-white' : 'text-slate-400'}`} />
                  <span>Overview & Analytics</span>
                </div>
              </button>

              <button
                onClick={() => {
                  setActiveTab('products');
                  setIsMobileNavOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                  activeTab === 'products'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Package className={`w-4 h-4 ${activeTab === 'products' ? 'text-white' : 'text-slate-400'}`} />
                  <span>Products & Stock</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {lowStockCount > 0 && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full font-bold bg-amber-50 text-amber-700 border border-amber-200/60">
                      {lowStockCount}
                    </span>
                  )}
                  <span className={`text-xs ${activeTab === 'products' ? 'text-slate-300' : 'text-slate-400'}`}>
                    {productList.length}
                  </span>
                </div>
              </button>

              <button
                onClick={() => {
                  setActiveTab('categories');
                  setIsMobileNavOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                  activeTab === 'categories'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Layers className={`w-4 h-4 ${activeTab === 'categories' ? 'text-white' : 'text-slate-400'}`} />
                  <span>Categories</span>
                </div>
                <span className={`text-xs ${activeTab === 'categories' ? 'text-slate-300' : 'text-slate-400'}`}>
                  {categories.length}
                </span>
              </button>

              <button
                onClick={() => {
                  setActiveTab('media');
                  setIsMobileNavOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                  activeTab === 'media'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <ImageIcon className={`w-4 h-4 ${activeTab === 'media' ? 'text-white' : 'text-slate-400'}`} />
                  <span>Media Vault</span>
                </div>
                <span className={`text-xs ${activeTab === 'media' ? 'text-slate-300' : 'text-slate-400'}`}>
                  {mediaItems.length}
                </span>
              </button>
            </div>

            {/* Nav Group 2: Fulfillment & Sales */}
            <div className="space-y-1 pt-2 border-t border-slate-100">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-3">
                Orders & Sales
              </span>

              <button
                onClick={() => {
                  setActiveTab('orders');
                  setIsMobileNavOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                  activeTab === 'orders'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <ShoppingCart className={`w-4 h-4 ${activeTab === 'orders' ? 'text-white' : 'text-slate-400'}`} />
                  <span>Orders</span>
                </div>
                {pendingOrders > 0 && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                    {pendingOrders} active
                  </span>
                )}
              </button>

              <button
                onClick={() => {
                  setActiveTab('coupons');
                  setIsMobileNavOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                  activeTab === 'coupons'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Percent className={`w-4 h-4 ${activeTab === 'coupons' ? 'text-white' : 'text-slate-400'}`} />
                  <span>Coupons & Promos</span>
                </div>
                <span className={`text-xs ${activeTab === 'coupons' ? 'text-slate-300' : 'text-slate-400'}`}>
                  {coupons.length}
                </span>
              </button>
            </div>

            {/* Nav Group 3: Storefront CMS & System */}
            <div className="space-y-1 pt-2 border-t border-slate-100">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-3">
                Storefront & System
              </span>

              <button
                onClick={() => {
                  setActiveTab('content');
                  setIsMobileNavOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                  activeTab === 'content'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <SlidersHorizontal className={`w-4 h-4 ${activeTab === 'content' ? 'text-white' : 'text-slate-400'}`} />
                  <span>Site Content & Banners</span>
                </div>
              </button>

              <button
                onClick={() => {
                  setActiveTab('ai');
                  setIsMobileNavOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                  activeTab === 'ai'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Bot className={`w-4 h-4 ${activeTab === 'ai' ? 'text-white' : 'text-slate-400'}`} />
                  <span>AI Operations</span>
                </div>
              </button>

              <button
                onClick={() => {
                  setActiveTab('settings');
                  setIsMobileNavOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                  activeTab === 'settings'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Settings className={`w-4 h-4 ${activeTab === 'settings' ? 'text-white' : 'text-slate-400'}`} />
                  <span>Settings & Cloud</span>
                </div>
              </button>
            </div>

            {/* Status note */}
            <div className="pt-2 border-t border-slate-100 text-xs text-slate-500">
              <div className="p-2.5 bg-slate-50/80 rounded-xl border border-slate-200/60">
                <div className="flex items-center gap-1.5 text-slate-700 font-semibold text-xs mb-0.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span>Accra Support Live</span>
                </div>
                <span className="text-[11px] text-slate-500 block truncate">Hotline: {siteContent.contact.phone}</span>
              </div>
            </div>
          </div>
        </aside>

        {/* Overlay backdrop for mobile navigation */}
        {isMobileNavOpen && (
          <div
            onClick={() => setIsMobileNavOpen(false)}
            className="fixed inset-0 bg-slate-950/40 z-40 lg:hidden backdrop-blur-xs transition-opacity animate-fade-in"
          />
        )}

        {/* ==========================================
            MAIN CONTENT STAGE
           ========================================== */}
        <main className="flex-1 min-w-0 space-y-6">
          {/* =========================================================================
              TAB 0: OVERVIEW & VISUAL ANALYTICS
             ========================================================================= */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Executive KPI Metrics Strip - exclusively on Overview */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {/* 1. Gross Sales */}
                <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs relative overflow-hidden group">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Gross Sales</span>
                    <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
                      <DollarSign className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="mt-3">
                    <span className="text-2xl font-bold text-slate-900 tracking-tight block">
                      {currencySymbol} {totalRevenue.toFixed(2)}
                    </span>
                    <span className="text-xs font-medium text-emerald-600 flex items-center gap-1 mt-1">
                      <TrendingUp className="w-3 h-3" />
                      <span>MoMo & Card Verified</span>
                    </span>
                  </div>
                </div>

                {/* 2. Total Orders */}
                <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs relative overflow-hidden group">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Orders</span>
                    <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
                      <ShoppingCart className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="mt-3">
                    <span className="text-2xl font-bold text-slate-900 tracking-tight block">
                      {orders.length}
                    </span>
                    <span className="text-xs font-medium text-slate-500 block mt-1">
                      {momoOrders} MoMo • {cardOrders} Card
                    </span>
                  </div>
                </div>

                {/* 3. Dispatches */}
                <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs relative overflow-hidden group">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Active Dispatches</span>
                    <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
                      <Truck className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="mt-3">
                    <span className="text-2xl font-bold text-slate-900 tracking-tight block">
                      {pendingOrders}
                    </span>
                    <span className="text-xs font-medium text-slate-500 block mt-1">
                      Courier Manifests
                    </span>
                  </div>
                </div>

                {/* 4. Products */}
                <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs relative overflow-hidden group">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Catalog Items</span>
                    <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
                      <Package className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="mt-3">
                    <span className="text-2xl font-bold text-slate-900 tracking-tight block">
                      {productList.length}
                    </span>
                    <span className={`text-xs font-medium block mt-1 ${lowStockCount > 0 ? 'text-amber-600 font-semibold' : 'text-emerald-600'}`}>
                      {lowStockCount > 0 ? `${lowStockCount} Low stock items` : 'Healthy stock levels'}
                    </span>
                  </div>
                </div>
              </div>
              {/* Category Revenue Distribution and Best Sellers */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Left 2 Cols: Category Sales Distribution */}
                <div className="lg:col-span-2 bg-white rounded-3xl p-6 border border-slate-200/90 shadow-2xs space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
                    <div>
                      <h4 className="font-black text-base text-slate-950">Sales Revenue by Category</h4>
                      <p className="text-xs text-slate-500">Distribution across Ghanaian cosmetics, fragrances, hampers & healthcare</p>
                    </div>
                    <span className="text-xs font-black text-[#581C87] bg-purple-50 px-3 py-1 rounded-full border border-purple-200/60 self-start sm:self-auto">
                      Total: {currencySymbol} {totalRevenue.toFixed(2)}
                    </span>
                  </div>

                  <div className="space-y-4">
                    {categoryNames.map(cat => {
                      const catRev = categorySalesStats[cat]?.totalRevenue || 0;
                      const catUnits = categorySalesStats[cat]?.count || 0;
                      const pct = totalRevenue > 0 ? (catRev / totalRevenue) * 100 : 0;

                      return (
                        <div key={cat} className="space-y-1.5">
                          <div className="flex justify-between items-center text-xs">
                            <span className="font-bold text-slate-800">{cat}</span>
                            <span className="font-extrabold text-[#581C87]">
                              GH₵ {catRev.toFixed(2)} ({catUnits} units • {pct.toFixed(1)}%)
                            </span>
                          </div>
                          <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-[#581C87] to-purple-500 rounded-full transition-all duration-500"
                              style={{ width: `${Math.min(100, Math.max(pct, 2))}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Payment Breakdown Cards */}
                  <div className="pt-4 border-t border-slate-100 grid grid-cols-2 gap-4 text-xs">
                    <div className="p-3.5 bg-amber-50/70 border border-amber-200/80 rounded-2xl">
                      <div className="flex items-center gap-1.5 text-amber-900 font-bold">
                        <Smartphone className="w-4 h-4 text-amber-600" />
                        <span>Mobile Money (MoMo / Telecel)</span>
                      </div>
                      <strong className="text-xl font-black text-amber-950 mt-1.5 block">
                        {momoOrders} Orders ({orders.length > 0 ? ((momoOrders / orders.length) * 100).toFixed(0) : 0}%)
                      </strong>
                    </div>

                    <div className="p-3.5 bg-blue-50/70 border border-blue-200/80 rounded-2xl">
                      <div className="flex items-center gap-1.5 text-blue-900 font-bold">
                        <CreditCard className="w-4 h-4 text-blue-600" />
                        <span>Card Payments (Paystack)</span>
                      </div>
                      <strong className="text-xl font-black text-blue-950 mt-1.5 block">
                        {cardOrders} Orders ({orders.length > 0 ? ((cardOrders / orders.length) * 100).toFixed(0) : 0}%)
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Right Col: Top 5 Best-Sellers Leaderboard */}
                <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-2xs space-y-4 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                      <h4 className="font-black text-base text-slate-950 flex items-center gap-2">
                        <Trophy className="w-4 h-4 text-amber-500" />
                        <span>Best-Sellers Leaderboard</span>
                      </h4>
                      <span className="text-[10px] font-bold text-slate-400 uppercase">Top 5</span>
                    </div>

                    <div className="divide-y divide-slate-100 mt-2">
                      {topProductsLeaderboard.map((item, idx) => (
                        <div key={item.product.id} className="py-2.5 flex items-center gap-3">
                          <span
                            className={`w-6 h-6 rounded-lg flex items-center justify-center font-black text-xs shrink-0 ${idx === 0
                              ? 'bg-amber-400 text-slate-950 shadow-xs'
                              : idx === 1
                                ? 'bg-slate-200 text-slate-800'
                                : 'bg-purple-100 text-purple-900'
                              }`}
                          >
                            {idx + 1}
                          </span>
                          <img
                            src={item.product.image}
                            alt={item.product.title}
                            className="w-10 h-10 object-cover rounded-xl bg-slate-100 shrink-0 border border-slate-200/80"
                          />
                          <div className="min-w-0 flex-1">
                            <h6 className="font-bold text-xs text-slate-900 truncate">{item.product.title}</h6>
                            <div className="flex justify-between items-center text-[11px] text-slate-500 mt-0.5">
                              <span>{item.unitsSold} units</span>
                              <strong className="text-[#581C87]">GH₵ {item.revenue.toFixed(2)}</strong>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100">
                    <button
                      onClick={() => handleGenerateAiReport()}
                      className="w-full py-2.5 bg-gradient-to-r from-[#1E0B36] to-purple-900 hover:from-purple-950 hover:to-purple-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Bot className="w-4 h-4 text-amber-300" />
                      <span>Run AI Operations Brief</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* =========================================================================
              TAB 1: PRODUCTS & CATALOG MANAGEMENT
             ========================================================================= */}
          {activeTab === 'products' && (
            <div className="bg-white rounded-3xl p-5 sm:p-7 border border-slate-200/90 shadow-2xs space-y-6">
              {/* Header Title & Actions */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <h3 className="text-xl sm:text-2xl font-black text-slate-950 tracking-tight">
                    Product Catalog & Stock Management
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Manage prices, stock counts, and pharmaceutical products.
                  </p>
                </div>

                <div className="flex flex-nowrap items-center gap-1.5 sm:gap-2 max-w-full overflow-x-auto no-scrollbar">
                  <button
                    onClick={() => exportProductsToCSV(productList)}
                    className="shrink-0 whitespace-nowrap px-3 py-2 border border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-slate-900 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95"
                    title="Export products to CSV / Excel"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </button>

                  {/* Segmented View Switcher */}
                  <div className="shrink-0 flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200/70">
                    <button
                      onClick={() => setProductViewMode('grid')}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${productViewMode === 'grid'
                        ? 'bg-white text-[#581C87] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                        }`}
                      title="Grid Card View"
                    >
                      <Grid className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Grid</span>
                    </button>
                    <button
                      onClick={() => setProductViewMode('table')}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${productViewMode === 'table'
                        ? 'bg-white text-[#581C87] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                        }`}
                      title="High-Density Table View"
                    >
                      <List className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Table</span>
                    </button>
                  </div>

                  <button
                    onClick={() => handleOpenAddModal()}
                    className="shrink-0 whitespace-nowrap px-4 py-2 bg-[#581C87] hover:bg-[#4C1D95] text-white rounded-xl text-xs font-black transition-all shadow-xs hover:shadow flex items-center gap-1.5 cursor-pointer active:scale-95"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Product</span>
                  </button>
                </div>
              </div>

              {/* Category Filter Pills Carousel */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 text-xs">
                <button
                  onClick={() => setProductCategoryFilter('All')}
                  className={`px-3.5 py-1.5 rounded-xl font-bold transition-all cursor-pointer whitespace-nowrap text-xs ${productCategoryFilter === 'All'
                    ? 'bg-gradient-to-r from-[#1E0B36] to-purple-900 text-white shadow-xs'
                    : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80 hover:text-slate-900'
                    }`}
                >
                  All Categories ({productList.length})
                </button>
                {categoryNames.map(cat => {
                  const count = productList.filter(p => p.category === cat).length;
                  return (
                    <button
                      key={cat}
                      onClick={() => setProductCategoryFilter(cat)}
                      className={`px-3.5 py-1.5 rounded-xl font-bold transition-all cursor-pointer whitespace-nowrap text-xs ${productCategoryFilter === cat
                        ? 'bg-gradient-to-r from-[#1E0B36] to-purple-900 text-white shadow-xs'
                        : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80 hover:text-slate-900'
                        }`}
                    >
                      {cat} ({count})
                    </button>
                  );
                })}
              </div>

              {/* Search and Stock Filter Bar */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-200/80">
                <div className="relative w-full sm:w-80">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search by title, SKU, or category..."
                    value={productSearch}
                    onChange={e => setProductSearch(e.target.value)}
                    className="w-full pl-9 pr-8 py-2 bg-white rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-[#581C87] transition-all"
                  />
                  {productSearch && (
                    <button
                      type="button"
                      onClick={() => setProductSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                      title="Clear search"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto no-scrollbar text-xs">
                  {(['all', 'in_stock', 'low_stock', 'out_of_stock', 'flash_deals'] as const).map(status => (
                    <button
                      key={status}
                      onClick={() => setProductStockFilter(status)}
                      className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer text-[11px] whitespace-nowrap flex items-center gap-1.5 ${productStockFilter === status
                        ? 'bg-[#1E0B36] text-white shadow-2xs'
                        : 'bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                    >
                      {status === 'all' && (
                        <>
                          <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                          <span>All Stock</span>
                        </>
                      )}
                      {status === 'in_stock' && (
                        <>
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          <span>In Stock</span>
                        </>
                      )}
                      {status === 'low_stock' && (
                        <>
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                          <span>Low Stock (≤10)</span>
                        </>
                      )}
                      {status === 'out_of_stock' && (
                        <>
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                          <span>Out of Stock</span>
                        </>
                      )}
                      {status === 'flash_deals' && (
                        <>
                          <Flame className="w-3.5 h-3.5 text-rose-500 fill-rose-500" />
                          <span>Flash Deals ({productList.filter(p => p.isFlashSale).length})</span>
                        </>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* Empty state if no products match */}
              {filteredProducts.length === 0 && (
                <div className="p-12 text-center space-y-3 bg-slate-50 rounded-2xl border border-dashed border-slate-300">
                  <Package className="w-8 h-8 text-slate-400 mx-auto" />
                  <h4 className="font-bold text-slate-800">No products match your search or filter</h4>
                  <p className="text-xs text-slate-500">Try adjusting your category filter, stock status, or search query.</p>
                  <button
                    onClick={() => {
                      setProductSearch('');
                      setProductCategoryFilter('All');
                      setProductStockFilter('all');
                    }}
                    className="px-4 py-2 bg-[#581C87] text-white text-xs font-bold rounded-xl cursor-pointer hover:bg-[#4C1D95] transition-colors"
                  >
                    Reset Filters
                  </button>
                </div>
              )}

              {/* Products Display (Grid View) */}
              {productViewMode === 'grid' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {filteredProducts.map(prod => {
                    const stock = prod.stockCount ?? 20;
                    const isLow = stock > 0 && stock <= 10;
                    const isOut = stock === 0;

                    return (
                      <div
                        key={prod.id}
                        className="bg-white rounded-2xl border border-slate-200/90 hover:border-purple-300 transition-all duration-200 hover:-translate-y-0.5 p-3.5 shadow-2xs hover:shadow-md flex flex-col justify-between group"
                      >
                        <div>
                          {/* Image Box */}
                          <div className="relative aspect-square w-full rounded-xl overflow-hidden bg-slate-100 mb-3 border border-slate-100">
                            <img
                              src={prod.image}
                              alt={prod.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              loading="lazy"
                            />
                            <div className="absolute top-2 left-2 flex flex-col gap-1 items-start">
                              <span className="text-[9.5px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-slate-950/75 text-white backdrop-blur-xs">
                                {prod.category}
                              </span>
                              {prod.isFlashSale && (
                                <span className={`text-[9.5px] font-black px-2 py-0.5 rounded-full shadow-xs flex items-center gap-1 ${
                                  isProductFlashDealActive(prod) ? 'bg-rose-600 text-white' : 'bg-slate-700 text-slate-200'
                                }`}>
                                  <Flame className="w-3 h-3 fill-current" />
                                  <span>{isProductFlashDealActive(prod) ? 'Flash Deal' : 'Flash Expired'}</span>
                                </span>
                              )}
                              {prod.isPreOrder && (
                                <span className="text-[9.5px] font-black px-2 py-0.5 rounded-full bg-amber-500 text-white shadow-xs">
                                  Pre-Order
                                </span>
                              )}
                              {prod.isDrugOrHealthcare && (
                                <span className="text-[9.5px] font-black px-2 py-0.5 rounded-full bg-blue-600 text-white shadow-xs">
                                  Rx Healthcare
                                </span>
                              )}
                            </div>

                            <div className="absolute bottom-2 right-2">
                              {isOut ? (
                                <span className="text-[10px] font-black bg-rose-600 text-white px-2 py-0.5 rounded-md shadow-xs flex items-center gap-1">
                                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                                  <span>Out of Stock</span>
                                </span>
                              ) : isLow ? (
                                <span className="text-[10px] font-black bg-amber-500 text-slate-950 px-2 py-0.5 rounded-md shadow-xs flex items-center gap-1">
                                  <span className="w-1.5 h-1.5 rounded-full bg-slate-950" />
                                  <span>Low: {stock} left</span>
                                </span>
                              ) : (
                                <span className="text-[10px] font-black bg-emerald-600 text-white px-2 py-0.5 rounded-md shadow-xs flex items-center gap-1">
                                  <span className="w-1.5 h-1.5 rounded-full bg-white" />
                                  <span>Stock: {stock}</span>
                                </span>
                              )}
                            </div>
                          </div>

                          <span className="text-[10px] font-bold text-slate-400 block uppercase tracking-wider">
                            {prod.sku || `DOLYN-${prod.id}`}
                          </span>
                          <h4 className="font-bold text-xs text-slate-950 line-clamp-2 mt-0.5" title={prod.title}>
                            {prod.title}
                          </h4>

                          <div className="mt-2 pt-2 border-t border-slate-100 flex items-baseline justify-between">
                            <span className="text-sm font-black text-[#581C87]">
                              {prod.price}
                            </span>
                            {prod.originalPrice && (
                              <span className="text-[11px] text-slate-400 line-through">
                                {prod.originalPrice}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between gap-1.5">
                          <button
                            onClick={() => handleOpenEditModal(prod)}
                            className="flex-1 py-1.5 px-2.5 bg-purple-50 hover:bg-purple-100 text-[#581C87] border border-purple-200/70 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer active:scale-95"
                          >
                            <Edit className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>

                          <button
                            onClick={() => handleToggleFlashSale(prod)}
                            className={`p-1.5 rounded-xl border transition-all cursor-pointer active:scale-95 ${
                              prod.isFlashSale
                                ? 'bg-rose-50 text-rose-600 border-rose-200 hover:bg-rose-100'
                                : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50 border-transparent hover:border-rose-200'
                            }`}
                            title={prod.isFlashSale ? "Remove from Flash Deals" : "Move to Flash Deals"}
                          >
                            <Flame className={`w-3.5 h-3.5 ${prod.isFlashSale ? 'fill-rose-500' : ''}`} />
                          </button>

                          <button
                            onClick={() => handleDuplicateProduct(prod)}
                            className="p-1.5 text-slate-500 hover:text-[#581C87] hover:bg-purple-50 border border-transparent hover:border-purple-200 rounded-xl transition-all cursor-pointer active:scale-95"
                            title="Duplicate product"
                          >
                            <Copy className="w-3.5 h-3.5 text-purple-600" />
                          </button>

                          <button
                            onClick={() => {
                              if (confirm(`Delete "${prod.title}" from store catalog?`)) {
                                deleteProduct(prod.id);
                              }
                            }}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 rounded-xl transition-all cursor-pointer active:scale-95"
                            title="Delete product"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                /* High-Density Table View */
                <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-2xs bg-white">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50/90 border-b border-slate-200 text-slate-700 font-extrabold uppercase text-[10px] tracking-wider">
                        <tr>
                          <th className="p-3.5">Product</th>
                          <th className="p-3.5">Category</th>
                          <th className="p-3.5">Price</th>
                          <th className="p-3.5">Stock Level</th>
                          <th className="p-3.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {paginatedProducts.map(prod => {
                          const stock = prod.stockCount ?? 20;
                          return (
                            <tr key={prod.id} className="hover:bg-purple-50/20 transition-colors">
                              <td className="p-3.5">
                                <div className="flex items-center gap-3">
                                  <img
                                    src={prod.image}
                                    alt={prod.title}
                                    className="w-11 h-11 object-cover rounded-xl bg-slate-100 shrink-0 border border-slate-200/80"
                                  />
                                  <div className="min-w-0">
                                    <h5 className="font-bold text-xs text-slate-900 truncate max-w-xs">{prod.title}</h5>
                                    <div className="flex items-center gap-1.5 mt-0.5">
                                      <span className="text-[10px] text-slate-400">{prod.sku || `DOLYN-${prod.id}`}</span>
                                      {prod.isFlashSale && (
                                        <span className={`inline-flex items-center gap-1 text-[9.5px] font-bold px-1.5 py-0.5 rounded ${
                                          isProductFlashDealActive(prod) ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-500'
                                        }`}>
                                          <Flame className="w-2.5 h-2.5 fill-current" />
                                          <span>{isProductFlashDealActive(prod) ? 'Flash Deal' : 'Flash Expired'}</span>
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="p-3.5">
                                <span className="bg-purple-100 text-[#581C87] text-[10px] font-bold px-2.5 py-0.5 rounded-full border border-purple-200/60">
                                  {prod.category}
                                </span>
                              </td>
                              <td className="p-3.5 font-black text-[#581C87]">
                                {prod.price}
                              </td>
                              <td className="p-3.5">
                                <span
                                  className={`text-[11px] font-black px-2.5 py-1 rounded-lg inline-flex items-center gap-1.5 ${stock <= 0
                                    ? 'bg-rose-100 text-rose-800'
                                    : stock <= 10
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-emerald-100 text-emerald-800'
                                    }`}
                                >
                                  <span className={`w-1.5 h-1.5 rounded-full ${stock <= 0 ? 'bg-rose-600' : stock <= 10 ? 'bg-amber-600' : 'bg-emerald-600'}`} />
                                  <span>{stock} in stock</span>
                                </span>
                              </td>
                              <td className="p-3.5 text-right relative">
                                <div className="relative inline-block text-left">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setOpenActionMenuId(openActionMenuId === prod.id ? null : prod.id);
                                    }}
                                    className={`p-2 rounded-xl border transition-all cursor-pointer ${openActionMenuId === prod.id
                                      ? 'bg-purple-100 text-[#581C87] border-purple-300 shadow-xs'
                                      : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200 hover:text-slate-900'
                                      }`}
                                    title="Product actions"
                                    aria-label="Actions"
                                  >
                                    <MoreVertical className="w-4 h-4" />
                                  </button>

                                  {openActionMenuId === prod.id && (
                                    <>
                                      <div
                                        className="fixed inset-0 z-40"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setOpenActionMenuId(null);
                                        }}
                                      />
                                      <div className="absolute right-0 top-full mt-1.5 w-44 bg-white rounded-2xl shadow-xl border border-slate-200/90 py-1.5 z-50 text-left animate-fade-in divide-y divide-slate-100">
                                        <div className="py-1">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setOpenActionMenuId(null);
                                              handleOpenEditModal(prod);
                                            }}
                                            className="w-full px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-purple-50 hover:text-[#581C87] flex items-center gap-2 cursor-pointer transition-colors"
                                          >
                                            <Edit className="w-3.5 h-3.5 text-[#581C87]" />
                                            <span>Edit Details</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setOpenActionMenuId(null);
                                              handleToggleFlashSale(prod);
                                            }}
                                            className={`w-full px-3.5 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                                              prod.isFlashSale
                                                ? 'text-rose-600 hover:bg-rose-50'
                                                : 'text-slate-700 hover:bg-purple-50 hover:text-[#581C87]'
                                            }`}
                                          >
                                            <Flame className={`w-3.5 h-3.5 ${prod.isFlashSale ? 'fill-rose-500' : ''}`} />
                                            <span>{prod.isFlashSale ? 'Remove from Flash' : 'Move to Flash'}</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setOpenActionMenuId(null);
                                              handleDuplicateProduct(prod);
                                            }}
                                            className="w-full px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-purple-50 hover:text-purple-700 flex items-center gap-2 cursor-pointer transition-colors"
                                          >
                                            <Copy className="w-3.5 h-3.5 text-purple-600" />
                                            <span>Duplicate</span>
                                          </button>
                                        </div>
                                        <div className="py-1">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setOpenActionMenuId(null);
                                              if (confirm(`Delete "${prod.title}" from store catalog?`)) {
                                                deleteProduct(prod.id);
                                              }
                                            }}
                                            className="w-full px-3.5 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 flex items-center gap-2 cursor-pointer transition-colors"
                                          >
                                            <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                                            <span>Delete Product</span>
                                          </button>
                                        </div>
                                      </div>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination Controls */}
                  {filteredProducts.length > 0 && (
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-3.5 py-3 border-t border-slate-200 bg-slate-50/70">
                      <span className="text-[11px] font-semibold text-slate-500">
                        Showing {Math.min((productTablePage - 1) * PRODUCTS_PER_PAGE + 1, filteredProducts.length)}–
                        {Math.min(productTablePage * PRODUCTS_PER_PAGE, filteredProducts.length)} of {filteredProducts.length} products
                      </span>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setProductTablePage(p => Math.max(1, p - 1))}
                          disabled={productTablePage <= 1}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          title="Previous page"
                          aria-label="Previous page"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>

                        {Array.from({ length: productTotalPages }, (_, i) => i + 1)
                          .filter(page =>
                            page === 1 ||
                            page === productTotalPages ||
                            Math.abs(page - productTablePage) <= 1
                          )
                          .map((page, idx, arr) => (
                            <React.Fragment key={page}>
                              {idx > 0 && arr[idx - 1] !== page - 1 && (
                                <span className="px-1 text-slate-400 text-[11px]">…</span>
                              )}
                              <button
                                type="button"
                                onClick={() => setProductTablePage(page)}
                                className={`min-w-7 h-7 px-2 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${productTablePage === page
                                  ? 'bg-[#581C87] text-white shadow-xs'
                                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                                  }`}
                              >
                                {page}
                              </button>
                            </React.Fragment>
                          ))}

                        <button
                          type="button"
                          onClick={() => setProductTablePage(p => Math.min(productTotalPages, p + 1))}
                          disabled={productTablePage >= productTotalPages}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          title="Next page"
                          aria-label="Next page"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* =========================================================================
              TAB: CATEGORIES & TAXONOMIES MANAGEMENT
             ========================================================================= */}
          {activeTab === 'categories' && (
            <div className="bg-white rounded-3xl p-5 sm:p-7 border border-slate-200/90 shadow-2xs space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-purple-100 text-[#581C87]">
                    Storefront Taxonomy
                  </span>
                  <h3 className="text-xl sm:text-2xl font-black text-slate-950 mt-1 tracking-tight">
                    Product Categories & Collections
                  </h3>
                  <p className="text-xs text-slate-500">
                    Create new collections, upload cover photos, or edit descriptions. Newly added categories update the shop and media vault in real time.
                  </p>
                </div>

                <button
                  onClick={handleOpenAddCategory}
                  className="px-4 py-2.5 bg-[#581C87] hover:bg-[#4C1D95] text-white rounded-xl text-xs font-black transition-all shadow-xs flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create New Category</span>
                </button>
              </div>

              {/* Categories Cards Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {categories.map(cat => {
                  const productCount = productList.filter(p => p.category === cat.title).length;
                  const mediaCount = mediaItems.filter(m => m.category === cat.title).length;

                  return (
                    <div
                      key={cat.id}
                      className="p-4 rounded-2xl border border-slate-200/90 hover:border-purple-300 transition-all bg-white shadow-2xs hover:shadow-md flex flex-col justify-between space-y-3 group"
                    >
                      <div className="flex items-start gap-3.5">
                        <div className="w-16 h-16 rounded-2xl overflow-hidden bg-purple-100 border border-purple-200 shrink-0">
                          <img
                            src={cat.icon}
                            alt={cat.title}
                            className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h4 className="font-extrabold text-sm text-slate-950 truncate">{cat.title}</h4>
                          <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5 leading-snug">
                            {cat.description || 'Collection of premium handcrafted Ghanaian enterprise goods.'}
                          </p>
                          <div className="flex items-center gap-2 mt-2 text-[10.5px] font-bold">
                            <span className="px-2 py-0.5 rounded-full bg-purple-100 text-[#581C87]">
                              {productCount} Products
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                              {mediaCount} Pictures
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-1 text-xs">
                        <button
                          onClick={() => {
                            setProductCategoryFilter(cat.title);
                            setActiveTab('products');
                          }}
                          className="flex-1 py-1 px-2 bg-purple-50 hover:bg-purple-100 text-[#581C87] text-[11px] font-bold rounded-lg transition-colors cursor-pointer text-center"
                        >
                          View Products
                        </button>

                        <button
                          onClick={() => {
                            setSelectedMediaCategory(cat.title);
                            setActiveTab('media');
                          }}
                          className="flex-1 py-1 px-2 bg-slate-50 hover:bg-slate-100 text-slate-700 text-[11px] font-semibold rounded-lg transition-colors cursor-pointer text-center"
                        >
                          Pictures
                        </button>

                        <button
                          onClick={() => handleOpenEditCategory(cat)}
                          className="p-1.5 text-slate-400 hover:text-[#581C87] rounded-lg transition-colors cursor-pointer"
                          title="Edit category"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => {
                            if (confirm(`Delete category "${cat.title}"? Products in this category will remain.`)) {
                              deleteCategory(cat.id);
                            }
                          }}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
                          title="Delete category"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* =========================================================================
              TAB 2: MEDIA & PICTURE LIBRARY (CATEGORY ASSET MANAGER)
             ========================================================================= */}
          {activeTab === 'media' && (
            <div className="bg-white rounded-3xl p-5 sm:p-7 border border-slate-200/90 shadow-2xs space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-purple-100 text-[#581C87]">
                    Category Visual Vault
                  </span>
                  <h3 className="text-xl sm:text-2xl font-black text-slate-950 mt-1 tracking-tight">
                    Picture Library & Category Photo Manager
                  </h3>
                  <p className="text-xs text-slate-500">
                    Upload pictures from your phone or PC into specific categories. Automatic canvas compression keeps storage lightweight.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span className="px-3 py-1 bg-[#1E0B36] text-white rounded-xl text-xs font-black">
                    {mediaItems.length} Visual Assets
                  </span>
                </div>
              </div>

              {/* Modern Upload Box with Dropzone Feel */}
              <div className="bg-gradient-to-br from-purple-50/70 via-white to-slate-50 p-5 sm:p-6 rounded-2xl border-2 border-dashed border-purple-300 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h4 className="text-sm font-black text-slate-950 flex items-center gap-2">
                      <Upload className="w-4 h-4 text-[#581C87]" />
                      <span>Upload New Picture to Category</span>
                    </h4>
                    <p className="text-xs text-slate-500">
                      Select target category, upload camera or high-res photos. Automatically compressed to ~65KB.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-600">Assign Category:</span>
                    <select
                      value={uploadTargetCategory}
                      onChange={e => setUploadTargetCategory(e.target.value)}
                      className="p-2 bg-white rounded-xl border border-purple-200 text-xs font-bold text-[#581C87] cursor-pointer"
                    >
                      {categoryNames.map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-3">
                  <input
                    type="file"
                    accept="image/*"
                    ref={mediaFileInputRef}
                    onChange={handleMediaFileSelected}
                    className="hidden"
                  />

                  <button
                    type="button"
                    onClick={() => mediaFileInputRef.current?.click()}
                    className="w-full sm:w-auto px-5 py-2.5 bg-white hover:bg-purple-50 text-[#581C87] border border-purple-300 rounded-xl text-xs font-black transition-all shadow-2xs flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Choose Photo from Device / Phone</span>
                  </button>

                  <div className="flex-1 w-full">
                    <input
                      type="text"
                      placeholder="Picture Title / Label (e.g. 250ml Whipped Shea Amber Jar)"
                      value={uploadTitle}
                      onChange={e => setUploadTitle(e.target.value)}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-xs focus:outline-none focus:border-[#581C87]"
                    />
                  </div>

                  {uploadPreview && (
                    <button
                      onClick={handleConfirmMediaUpload}
                      className="w-full sm:w-auto px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      <span>Save to {uploadTargetCategory}</span>
                    </button>
                  )}
                </div>

                {uploadPreview && (
                  <div className="flex items-center gap-4 p-3 bg-white rounded-xl border border-emerald-200 animate-fade-in">
                    <img
                      src={uploadPreview}
                      alt="Staged Preview"
                      className="w-14 h-14 object-cover rounded-lg border border-slate-200"
                    />
                    <div className="min-w-0 text-xs">
                      <span className="text-[10px] uppercase font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                        Ready to Save ({uploadFileSize})
                      </span>
                      <h5 className="font-bold text-slate-950 truncate mt-1">
                        {uploadTitle || 'Untitled Category Picture'}
                      </h5>
                      <p className="text-[11px] text-slate-500">
                        Target: <strong>{uploadTargetCategory}</strong>
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        setUploadPreview(null);
                        setUploadTitle('');
                        if (mediaFileInputRef.current) mediaFileInputRef.current.value = '';
                      }}
                      className="ml-auto text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {/* Category Filter Tabs for Media Library */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 text-xs">
                <button
                  onClick={() => setSelectedMediaCategory('All')}
                  className={`px-3.5 py-1.5 rounded-xl font-bold transition-all cursor-pointer whitespace-nowrap ${selectedMediaCategory === 'All'
                    ? 'bg-[#1E0B36] text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                >
                  All Pictures ({mediaItems.length})
                </button>
                {categoryNames.map(cat => {
                  const count = mediaItems.filter(m => m.category === cat).length;
                  return (
                    <button
                      key={cat}
                      onClick={() => setSelectedMediaCategory(cat)}
                      className={`px-3.5 py-1.5 rounded-xl font-bold transition-all cursor-pointer whitespace-nowrap ${selectedMediaCategory === cat
                        ? 'bg-[#1E0B36] text-white shadow-2xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                    >
                      {cat} ({count})
                    </button>
                  );
                })}
              </div>

              {/* Media Search */}
              <div className="relative w-full max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search pictures by title or category..."
                  value={mediaSearch}
                  onChange={e => setMediaSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 rounded-xl text-xs border border-slate-200 focus:outline-none focus:border-[#581C87]"
                />
              </div>

              {/* Pictures Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
                {filteredMedia.map(item => (
                  <div
                    key={item.id}
                    className="bg-white rounded-2xl border border-slate-200/90 hover:border-purple-300 transition-all overflow-hidden shadow-2xs hover:shadow-md flex flex-col justify-between group"
                  >
                    <div className="relative aspect-square w-full bg-slate-100 overflow-hidden">
                      <img
                        src={item.url}
                        alt={item.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        loading="lazy"
                      />

                      <div className="absolute top-2 left-2">
                        <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-slate-950/75 text-white backdrop-blur-xs">
                          {item.category.split('&')[0]}
                        </span>
                      </div>

                      <button
                        onClick={() => setPreviewLightboxImage(item)}
                        className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white cursor-pointer"
                        title="View Full Size"
                      >
                        <Eye className="w-6 h-6" />
                      </button>
                    </div>

                    <div className="p-3">
                      <h5 className="font-bold text-xs text-slate-900 line-clamp-1" title={item.title}>
                        {item.title}
                      </h5>
                      <span className="text-[10px] text-slate-400 block mt-0.5 truncate">
                        {item.category}
                      </span>

                      <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-1">
                        <button
                          onClick={() => handleOpenAddModal(item.url, item.category)}
                          className="flex-1 py-1 px-2 bg-purple-50 hover:bg-purple-100 text-[#581C87] text-[10px] font-bold rounded-lg transition-colors cursor-pointer text-center truncate"
                        >
                          + Use in Product
                        </button>

                        <button
                          onClick={() => handleCopyUrl(item.url)}
                          className="p-1 text-slate-500 hover:text-purple-700 hover:bg-slate-100 rounded-lg cursor-pointer transition-colors"
                          title="Copy picture URL"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>

                        {item.isCustom && (
                          <button
                            onClick={() => {
                              if (confirm(`Remove picture "${item.title}"?`)) {
                                deleteMediaItem(item.id);
                              }
                            }}
                            className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer transition-colors"
                            title="Delete photo"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* =========================================================================
              TAB 3: ORDERS & COURIER DISPATCH WAYBILLS
             ========================================================================= */}
          {activeTab === 'orders' && (
            <div className="bg-white rounded-3xl p-5 sm:p-7 border border-slate-200/90 shadow-2xs space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <h3 className="text-xl sm:text-2xl font-black text-slate-950 tracking-tight">
                    Customer Orders & Courier Logistics
                  </h3>
                  <p className="text-xs text-slate-500">
                    Track delivery dispatches across Greater Accra and regional couriers with Mobile Money verification and printable waybills.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => exportOrdersToCSV(orders)}
                    className="px-3.5 py-2 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
                    title="Export orders to CSV"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </button>

                  <span className="px-3 py-1 bg-amber-100 text-amber-900 rounded-xl text-xs font-black">
                    {pendingOrders} Pending Dispatch
                  </span>
                </div>
              </div>

              {/* Filter buttons, search, and bulk select */}
              <div className="flex flex-col md:flex-row items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5 text-xs w-full md:w-auto">
                  <button
                    onClick={toggleSelectAllOrders}
                    className="px-3 py-1.5 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold flex items-center gap-1.5 cursor-pointer transition-colors active:scale-95"
                  >
                    {selectedOrderIds.length > 0 && selectedOrderIds.length === filteredOrders.length ? (
                      <CheckSquare className="w-3.5 h-3.5 text-[#581C87]" />
                    ) : (
                      <Square className="w-3.5 h-3.5 text-slate-400" />
                    )}
                    <span>Select All</span>
                  </button>

                  {['All', 'New', 'Confirmed', 'In Packing', 'Out for Delivery', 'Delivered'].map(status => (
                    <button
                      key={status}
                      onClick={() => setOrderStatusFilter(status)}
                      className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer transition-all active:scale-95 ${orderStatusFilter === status
                        ? 'bg-gradient-to-r from-[#1E0B36] to-purple-900 text-white shadow-xs'
                        : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80 hover:text-slate-900'
                        }`}
                    >
                      {status}
                    </button>
                  ))}
                </div>

                <div className="relative w-full md:w-72">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search by ID, name, phone..."
                    value={orderSearch}
                    onChange={e => setOrderSearch(e.target.value)}
                    className="w-full pl-8 pr-8 py-2 bg-slate-50 rounded-xl text-xs border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-[#581C87] transition-all"
                  />
                  {orderSearch && (
                    <button
                      type="button"
                      onClick={() => setOrderSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                      title="Clear search"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Floating Bulk Action Bar */}
              {selectedOrderIds.length > 0 && (
                <div className="p-3 bg-[#1E0B36] text-white rounded-2xl shadow-xl flex flex-wrap items-center justify-between gap-3 animate-fade-in text-xs font-bold">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                    <span>{selectedOrderIds.length} orders selected</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] text-purple-200">Set Status:</span>
                    <button
                      onClick={() => handleBatchUpdateStatus('Confirmed')}
                      className="px-2.5 py-1 bg-white/20 hover:bg-white/30 rounded-lg transition-colors cursor-pointer"
                    >
                      Confirmed
                    </button>
                    <button
                      onClick={() => handleBatchUpdateStatus('In Packing')}
                      className="px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-lg transition-colors cursor-pointer"
                    >
                      In Packing
                    </button>
                    <button
                      onClick={() => handleBatchUpdateStatus('Out for Delivery')}
                      className="px-2.5 py-1 bg-blue-500 hover:bg-blue-600 text-white rounded-lg transition-colors cursor-pointer"
                    >
                      Out for Delivery
                    </button>
                    <button
                      onClick={() => handleBatchUpdateStatus('Delivered')}
                      className="px-2.5 py-1 bg-emerald-500 hover:bg-emerald-600 text-white rounded-lg transition-colors cursor-pointer"
                    >
                      Delivered
                    </button>
                    <button
                      onClick={() => setSelectedOrderIds([])}
                      className="px-2 py-1 text-purple-200 hover:text-white cursor-pointer ml-2"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Orders list */}
              <div className="space-y-4">
                {filteredOrders.map(order => {
                  const isSelected = selectedOrderIds.includes(order.id);

                  return (
                    <div
                      key={order.id}
                      className={`p-5 rounded-2xl border transition-all bg-white shadow-2xs space-y-4 ${isSelected ? 'border-[#581C87] ring-2 ring-purple-100' : 'border-slate-200 hover:border-purple-300'
                        }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => toggleSelectOrder(order.id)}
                            className="cursor-pointer text-slate-500 hover:text-[#581C87]"
                          >
                            {isSelected ? (
                              <CheckSquare className="w-4 h-4 text-[#581C87]" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-300" />
                            )}
                          </button>

                          <span className="font-black text-sm text-slate-950">{order.id}</span>
                          <span className="text-xs bg-purple-100 text-[#581C87] font-bold px-2 py-0.5 rounded">
                            {order.deliveryType}
                          </span>
                          <span className="text-xs text-slate-400">{order.createdAt}</span>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="text-xs text-slate-500 font-bold">Status:</span>
                          <select
                            value={order.status}
                            onChange={e => updateOrderStatus(order.id, e.target.value as any)}
                            className={`text-xs p-1.5 rounded-lg border font-bold cursor-pointer ${order.status === 'Delivered'
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                              : order.status === 'Out for Delivery'
                                ? 'bg-blue-50 border-blue-300 text-blue-800'
                                : order.status === 'In Packing'
                                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                                  : 'bg-purple-50 border-purple-300 text-[#581C87]'
                              }`}
                          >
                            <option value="New">New</option>
                            <option value="Confirmed">Confirmed</option>
                            <option value="In Packing">In Packing</option>
                            <option value="Out for Delivery">Out for Delivery</option>
                            <option value="Delivered">Delivered</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                        <div>
                          <span className="text-slate-400 block font-bold uppercase text-[10px]">Customer & Destination</span>
                          <strong className="text-slate-950 block text-sm mt-0.5">{order.customerName}</strong>
                          <div className="flex items-center gap-1.5 mt-1 text-slate-700">
                            <Phone className="w-3.5 h-3.5 text-purple-700" />
                            <a href={`tel:${order.customerPhone}`} className="hover:underline">{order.customerPhone}</a>
                          </div>
                          <p className="text-slate-700 mt-1 font-bold">{order.deliveryRegion}</p>
                          <p className="text-slate-500 text-[11px]">{order.deliveryAddress}</p>
                        </div>

                        <div>
                          <span className="text-slate-400 block font-bold uppercase text-[10px]">Ordered Items</span>
                          <ul className="space-y-1 mt-1">
                            {order.items.map((item, idx) => (
                              <li key={idx} className="text-slate-800">
                                • {item.quantity}x {item.product.title}
                                {item.selectedSize && ` (${item.selectedSize})`}
                              </li>
                            ))}
                          </ul>
                          {order.customNotes && (
                            <p className="text-[11px] text-purple-900 bg-purple-50 p-2 rounded-xl mt-2 font-medium border border-purple-100">
                              Note: &quot;{order.customNotes}&quot;
                            </p>
                          )}
                        </div>

                        <div className="md:text-right flex flex-col justify-between">
                          <div>
                            <span className="text-slate-400 block font-bold uppercase text-[10px]">Payment & Total</span>
                            <strong className="text-emerald-700 block font-bold text-sm mt-0.5">
                              {order.paymentMethod} (Verified)
                            </strong>
                            {order.momoNumber && (
                              <span className="text-slate-500 text-[11px] block">MoMo: {order.momoNumber}</span>
                            )}
                            {order.paymentRef && (
                              <span className="text-[#581C87] font-mono text-[10.5px] font-bold block">Ref: {order.paymentRef}</span>
                            )}
                            <span className="text-lg font-black text-[#581C87] block mt-1">
                              {currencySymbol} {order.total.toFixed(2)}
                            </span>
                          </div>

                          {/* Order Action Buttons */}
                          <div className="pt-3 flex flex-wrap md:justify-end gap-2">
                            {/* 1-Click Courier Dispatch Slip */}
                            <button
                              onClick={() => setActiveDispatchOrder(order)}
                              className="px-3 py-2 bg-[#1E0B36] hover:bg-[#2E0F54] text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95"
                              title="Generate Printable Courier Waybill"
                            >
                              <FileText className="w-3.5 h-3.5 text-amber-300" />
                              <span>Dispatch Slip</span>
                            </button>

                            {/* Quick WhatsApp update */}
                            <a
                              href={`https://wa.me/${order.customerPhone.replace(/\D/g, '')}?text=${encodeURIComponent(
                                `Hello ${order.customerName}, this is Packed by Dolyn. Your order ${order.id} is currently: ${order.status}. Contact ${siteContent.contact.phone} for any logistics inquiries. Thank you!`
                              )}`}
                              target="_blank"
                              rel="noreferrer"
                              className="px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300/80 rounded-xl text-xs font-bold transition-all inline-flex items-center gap-1.5 active:scale-95 shadow-2xs"
                            >
                              <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                              <span>WhatsApp</span>
                            </a>

                            <button
                              onClick={() => setActiveReceiptOrder(order)}
                              className="px-3 py-2 bg-purple-50 hover:bg-purple-100 text-[#581C87] border border-purple-200 rounded-xl text-xs font-bold transition-all cursor-pointer active:scale-95"
                            >
                              Receipt
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* =========================================================================
              TAB 4: COUPONS & PROMO CODES
             ========================================================================= */}
          {activeTab === 'coupons' && (
            <div className="bg-white rounded-3xl p-5 sm:p-7 border border-slate-200/90 shadow-2xs space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <h3 className="text-xl sm:text-2xl font-black text-slate-950 tracking-tight">
                    Store Discount Codes & Promotions
                  </h3>
                  <p className="text-xs text-slate-500">
                    Create and manage promo vouchers (e.g. DOLYN10, VALENTINE15) for online customers.
                  </p>
                </div>

                <button
                  onClick={() => setIsAddingCoupon(true)}
                  className="px-4 py-2.5 bg-[#581C87] hover:bg-[#4C1D95] text-white rounded-xl text-xs font-black transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create New Coupon</span>
                </button>
              </div>

              {/* Coupons Table */}
              <div className="border border-slate-200 rounded-2xl overflow-hidden overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-900 font-black uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="p-3.5">Promo Code</th>
                      <th className="p-3.5">Discount</th>
                      <th className="p-3.5">Campaign Description</th>
                      <th className="p-3.5">Times Used</th>
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {coupons.map(coupon => (
                      <tr key={coupon.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="p-3.5 font-black text-sm text-[#581C87]">
                          <span className="px-2.5 py-1 bg-purple-50 border border-purple-200 rounded-lg">
                            {coupon.code}
                          </span>
                        </td>
                        <td className="p-3.5 font-bold text-emerald-700">
                          {coupon.discountPercent}% OFF
                        </td>
                        <td className="p-3.5 text-slate-600">
                          {coupon.description || 'Promotional coupon'}
                        </td>
                        <td className="p-3.5 text-slate-700 font-bold">
                          {coupon.usageCount} checkouts
                        </td>
                        <td className="p-3.5">
                          <button
                            onClick={() => toggleCouponStatus(coupon.id)}
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full cursor-pointer transition-colors ${coupon.isActive
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-500'
                              }`}
                          >
                            {coupon.isActive ? 'Active' : 'Inactive'}
                          </button>
                        </td>
                        <td className="p-3.5 text-right">
                          <button
                            onClick={() => {
                              if (confirm(`Delete coupon "${coupon.code}"?`)) {
                                deleteCoupon(coupon.id);
                              }
                            }}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer transition-colors"
                            title="Delete coupon"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Create Coupon Modal */}
              {isAddingCoupon && (
                <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fade-in">
                  <form
                    onSubmit={handleCreateCoupon}
                    className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border border-purple-200 space-y-4 text-xs"
                  >
                    <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                      <h4 className="font-extrabold text-base text-slate-950">Create Promotional Coupon</h4>
                      <button
                        type="button"
                        onClick={() => setIsAddingCoupon(false)}
                        className="text-slate-400 hover:text-slate-700"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>

                    <div>
                      <label className="block font-bold mb-1">Coupon Code *</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. MOTHERSDAY15"
                        value={newCouponCode}
                        onChange={e => setNewCouponCode(e.target.value.toUpperCase())}
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold uppercase text-[#581C87]"
                      />
                    </div>

                    <div>
                      <label className="block font-bold mb-1">Discount Percentage (%) *</label>
                      <input
                        type="number"
                        min="1"
                        max="90"
                        required
                        value={newCouponPercent}
                        onChange={e => setNewCouponPercent(e.target.value)}
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                      />
                    </div>

                    <div>
                      <label className="block font-bold mb-1">Description / Campaign</label>
                      <input
                        type="text"
                        placeholder="e.g. 15% off Mother's Day wellness gift hampers"
                        value={newCouponDesc}
                        onChange={e => setNewCouponDesc(e.target.value)}
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                      />
                    </div>

                    <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setIsAddingCoupon(false)}
                        className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-5 py-2 bg-[#581C87] hover:bg-[#4C1D95] text-white font-black rounded-xl cursor-pointer shadow-xs"
                      >
                        Activate Coupon
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          )}

          {/* =========================================================================
              TAB 5: EXECUTIVE AI BRIEFING
             ========================================================================= */}
          {activeTab === 'ai' && (
            <div className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/90 shadow-2xs space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-4">
                <div>
                  <span className="text-[10px] font-black uppercase text-amber-600 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200">
                    AI Assistant
                  </span>
                  <h3 className="text-xl sm:text-2xl font-black text-slate-950 mt-1 tracking-tight">
                    Executive Operational Briefing
                  </h3>
                  <p className="text-xs text-slate-500">
                    AI-driven synthesis of today&apos;s orders, Accra logistics, low stock alerts, and personalized packaging requests for Gwendolyn Barnie Boahen.
                  </p>
                </div>

                <button
                  onClick={handleGenerateAiReport}
                  disabled={isGeneratingAi}
                  className="inline-flex items-center space-x-2 bg-gradient-to-r from-[#1E0B36] to-purple-800 hover:from-purple-950 hover:to-purple-900 text-white px-5 py-3 rounded-xl text-xs font-black shadow-xs cursor-pointer transition-all disabled:opacity-50"
                >
                  {isGeneratingAi ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin text-amber-300" />
                      <span>Analyzing with AI...</span>
                    </>
                  ) : (
                    <>
                      <Bot className="w-4 h-4 text-amber-300" />
                      <span>Generate Executive AI Summary</span>
                    </>
                  )}
                </button>
              </div>

              {aiReport ? (
                <div className="bg-purple-50/60 p-6 rounded-2xl border border-purple-200/80 text-xs text-slate-800 leading-relaxed font-sans whitespace-pre-wrap shadow-inner">
                  {aiReport}
                </div>
              ) : (
                <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-10 text-center space-y-3">
                  <Bot className="w-8 h-8 text-purple-600 mx-auto" />
                  <h4 className="font-bold text-slate-900">No AI Briefing Generated Today</h4>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Click the button above to run an AI operational brief analyzing your active customer orders, dispatch schedules, and low stock items.
                  </p>
                  <button
                    onClick={handleGenerateAiReport}
                    className="px-5 py-2.5 bg-[#581C87] text-white text-xs font-bold rounded-xl shadow-xs cursor-pointer hover:bg-[#4C1D95]"
                  >
                    Generate Daily Briefing Now
                  </button>
                </div>
              )}
            </div>
          )}

          {/* =========================================================================
              TAB 6: SETTINGS, BACKUPS & SECURITY
             ========================================================================= */}
          {activeTab === 'settings' && (
            <div className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/90 shadow-2xs space-y-8">
              <div className="pb-4 border-b border-slate-100">
                <h3 className="text-xl font-black text-slate-950 tracking-tight">Business Settings & Data Protection</h3>
                <p className="text-xs text-slate-500">
                  Manage owner access credentials, backup and restore your product catalog and pictures.
                </p>
              </div>

              {/* Section A: Security & Account Credentials */}
              {isSupabaseConfigured() ? (
                <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3 text-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <h4 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-emerald-600" />
                        <span>Admin Account Password</span>
                      </h4>
                      <p className="text-slate-500 text-xs">
                        Signed in as <strong className="text-slate-700">{cloudAdminEmail || 'Admin Account'}</strong>. Re-enter your current password to update it.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsChangingPassword(!isChangingPassword);
                        setPasswordChangeError('');
                      }}
                      className="self-start sm:self-auto px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-medium cursor-pointer transition-colors"
                    >
                      {isChangingPassword ? 'Cancel' : 'Change Password'}
                    </button>
                  </div>

                  {isChangingPassword && (
                    <form onSubmit={handleUpdateAdminPassword} className="pt-3 border-t border-slate-200 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Current Password
                          </label>
                          <input
                            type="password"
                            required
                            autoComplete="current-password"
                            placeholder="••••••••"
                            value={currentPasswordInput}
                            onChange={e => setCurrentPasswordInput(e.target.value)}
                            className="w-full p-2.5 bg-white rounded-xl border border-slate-300 focus:outline-none focus:border-slate-900 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            New Password (min 8 chars)
                          </label>
                          <input
                            type="password"
                            required
                            minLength={8}
                            autoComplete="new-password"
                            placeholder="At least 8 characters"
                            value={newPasswordInput}
                            onChange={e => setNewPasswordInput(e.target.value)}
                            className="w-full p-2.5 bg-white rounded-xl border border-slate-300 focus:outline-none focus:border-slate-900 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Confirm New Password
                          </label>
                          <input
                            type="password"
                            required
                            minLength={8}
                            autoComplete="new-password"
                            placeholder="Repeat new password"
                            value={confirmPasswordInput}
                            onChange={e => setConfirmPasswordInput(e.target.value)}
                            className="w-full p-2.5 bg-white rounded-xl border border-slate-300 focus:outline-none focus:border-slate-900 text-xs"
                          />
                        </div>
                      </div>

                      {passwordChangeError && (
                        <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                          {passwordChangeError}
                        </p>
                      )}

                      <button
                        type="submit"
                        disabled={isUpdatingPassword}
                        className="w-full sm:w-auto px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl cursor-pointer transition-colors disabled:opacity-60"
                      >
                        {isUpdatingPassword ? 'Updating Password...' : 'Update Admin Password'}
                      </button>
                    </form>
                  )}
                </div>
              ) : (
                <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3 text-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <h4 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-slate-700" />
                        <span>Local Admin Access PIN</span>
                      </h4>
                      <p className="text-slate-500 text-xs">
                        Current 4-digit PIN is used for local offline unlock (connect Supabase for full email + password authentication).
                      </p>
                    </div>
                    <button
                      onClick={() => setIsChangingPin(!isChangingPin)}
                      className="self-start sm:self-auto px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-medium cursor-pointer transition-colors"
                    >
                      {isChangingPin ? 'Cancel' : 'Change Security PIN'}
                    </button>
                  </div>

                  {isChangingPin && (
                    <form onSubmit={handleSaveNewPin} className="pt-3 border-t border-slate-200 flex flex-wrap items-center gap-2">
                      <input
                        type="password"
                        maxLength={4}
                        required
                        placeholder="Enter new 4-digit PIN"
                        value={newPinInput}
                        onChange={e => setNewPinInput(e.target.value.replace(/\D/g, ''))}
                        className="p-2 bg-white rounded-xl border border-slate-300 w-full sm:w-44 font-black tracking-widest text-center text-sm"
                      />
                      <button
                        type="submit"
                        className="w-full sm:w-auto px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl cursor-pointer"
                      >
                        Save New PIN
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* Section B: Cloud Database & Realtime Multi-Device Sync */}
              <div className="p-5 rounded-2xl border border-blue-200 bg-blue-50/40 space-y-4 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <h4 className="font-extrabold text-sm text-slate-950 flex items-center gap-1.5">
                        <Activity className="w-4 h-4 text-blue-600" />
                        <span>Supabase Cloud Database & Realtime Sync</span>
                      </h4>
                      {isSupabaseConfigured() ? (
                        <span className="inline-flex items-center gap-1 text-[9.5px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          Realtime Connected
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[9.5px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                          Local-First Standby
                        </span>
                      )}
                    </div>
                    <p className="text-slate-500 text-[11px]">
                      Persists your products, categories, coupons, picture library and orders to the cloud, with real-time sync between customer phones and your executive laptop.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => refreshCloudData()}
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold cursor-pointer transition-colors flex items-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Sync Now</span>
                    </button>
                    {isSupabaseConfigured() && (
                      <button
                        type="button"
                        onClick={handleDisconnectCloud}
                        className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl font-bold cursor-pointer transition-colors"
                      >
                        Disconnect
                      </button>
                    )}
                  </div>
                </div>

                <form onSubmit={handleSaveCloudConfig} className="space-y-3 pt-2 border-t border-blue-100">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Supabase Project URL
                      </label>
                      <input
                        type="url"
                        placeholder="https://your-project.supabase.co"
                        value={supabaseUrlInput}
                        onChange={e => setSupabaseUrlInput(e.target.value)}
                        className="w-full p-2.5 bg-white rounded-xl border border-slate-300 focus:outline-none focus:border-blue-500 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Supabase Anon / Public API Key
                      </label>
                      <input
                        type="password"
                        placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                        value={supabaseKeyInput}
                        onChange={e => setSupabaseKeyInput(e.target.value)}
                        className="w-full p-2.5 bg-white rounded-xl border border-slate-300 focus:outline-none focus:border-blue-500 font-mono text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleTestCloudConnection}
                        disabled={isTestingCloud}
                        className="px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl font-bold transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {isTestingCloud ? (
                          <>
                            <div className="w-3.5 h-3.5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                            <span>Testing...</span>
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
                            <span>Test Connection</span>
                          </>
                        )}
                      </button>

                      <button
                        type="submit"
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold transition-all cursor-pointer shadow-2xs"
                      >
                        Save & Connect Supabase
                      </button>
                    </div>

                    <span className="text-[10px] text-slate-400">
                      SQL Schema ready in <strong className="text-slate-600 font-mono">supabase/schema.sql</strong>
                    </span>
                  </div>

                  {cloudTestResult && (
                    <div
                      className={`p-2.5 rounded-xl text-xs font-bold flex items-center gap-2 ${cloudTestResult.success
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-rose-50 text-rose-800 border border-rose-200'
                        }`}
                    >
                      {cloudTestResult.success ? (
                        <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                      )}
                      <span>{cloudTestResult.message}</span>
                    </div>
                  )}
                </form>
              </div>

              {/* Section C: Data Backup & Restore */}
              <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-3 text-xs">
                <div className="space-y-0.5">
                  <h4 className="font-extrabold text-sm text-slate-950 flex items-center gap-1.5">
                    <Download className="w-4 h-4 text-[#581C87]" />
                    <span>Store Data Backup & Restoration (JSON / CSV)</span>
                  </h4>
                  <p className="text-slate-500 text-[11px]">
                    Download a full backup file containing all your custom products, category photos, and orders to keep safely on your computer or phone.
                  </p>
                </div>

                <input
                  type="file"
                  accept=".json"
                  ref={backupFileInputRef}
                  onChange={handleRestoreFileSelected}
                  className="hidden"
                />

                <div className="flex flex-wrap items-center gap-2.5 pt-2">
                  <button
                    onClick={() =>
                      exportFullStoreBackup({
                        products: productList,
                        orders,
                        media: mediaItems,
                        coupons,
                        categories
                      })
                    }
                    className="px-4 py-2.5 bg-[#1E0B36] hover:bg-[#2E0F54] text-white rounded-xl font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-amber-300" />
                    <span>Download Full Store Backup (.json)</span>
                  </button>

                  <button
                    onClick={() => backupFileInputRef.current?.click()}
                    className="px-4 py-2.5 bg-white hover:bg-purple-50 text-[#581C87] border border-purple-300 rounded-xl font-bold transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Restore from Backup File</span>
                  </button>

                  <button
                    onClick={() => exportOrdersToCSV(orders)}
                    className="px-3.5 py-2.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl font-semibold transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <FileText className="w-4 h-4" />
                    <span>Orders CSV</span>
                  </button>

                  <button
                    onClick={() => exportProductsToCSV(productList)}
                    className="px-3.5 py-2.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl font-semibold transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <FileText className="w-4 h-4" />
                    <span>Products CSV</span>
                  </button>
                </div>
              </div>

              {/* Section C: Business & Delivery Profile */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
                <div className="space-y-3 p-5 rounded-2xl border border-slate-200 bg-slate-50/50">
                  <h4 className="font-bold text-sm text-[#581C87]">Enterprise Profile</h4>
                  <div>
                    <span className="text-slate-400 block font-semibold">Registered Entity</span>
                    <strong className="text-slate-900">Packed by Dolyn</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-semibold">Authorized Managing Director</span>
                    <strong className="text-slate-900">Gwendolyn Barnie Boahen</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-semibold">Contact Phone & WhatsApp</span>
                    <strong className="text-slate-900">{siteContent.contact.phone}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-semibold">Official Email</span>
                    <strong className="text-slate-900">{siteContent.contact.email}</strong>
                  </div>
                </div>

                <div className="space-y-3 p-5 rounded-2xl border border-slate-200 bg-slate-50/50">
                  <h4 className="font-bold text-sm text-[#581C87]">Delivery Rates in Ghana</h4>
                  <div className="flex justify-between py-1 border-b border-slate-200">
                    <span className="text-slate-600">Greater Accra Same-Day Dispatch</span>
                    <strong className="text-[#581C87]">GH₵ 35.00</strong>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-200">
                    <span className="text-slate-600">Express Priority Dispatch</span>
                    <strong className="text-[#581C87]">GH₵ 50.00</strong>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-200">
                    <span className="text-slate-600">Regional Courier (Kumasi, Takoradi, etc.)</span>
                    <strong className="text-[#581C87]">GH₵ 60.00</strong>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-slate-600">Warehouse Customer Pickup</span>
                    <strong className="text-emerald-700">Free (GH₵ 0.00)</strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* =========================================================================
              TAB 8: STOREFRONT CONTENT & BANNERS (CMS)
             ========================================================================= */}
          {activeTab === 'content' && (
            <div className="bg-white rounded-3xl p-5 sm:p-7 border border-slate-200/90 shadow-2xs space-y-6">
              {/* Header Title & Actions */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 rounded-lg bg-purple-100 text-[#581C87]">
                      <SlidersHorizontal className="w-4 h-4" />
                    </span>
                    <h3 className="text-xl sm:text-2xl font-black text-slate-950 tracking-tight">
                      Storefront Content & Banners CMS
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Live edit hero carousel slides, promotional campaign banners, the brand story, and direct contact details.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetDraftContent}
                    className="px-3.5 py-2 border border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-slate-900 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95"
                    title="Restore default brand content"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Defaults</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveDraftContent}
                    disabled={isSavingContent}
                    className="px-4 py-2 bg-[#581C87] hover:bg-[#4C1D95] text-white rounded-xl text-xs font-black transition-all shadow-xs hover:shadow flex items-center gap-1.5 cursor-pointer active:scale-95"
                  >
                    {isSavingContent ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-300" />
                    ) : (
                      <Check className="w-3.5 h-3.5 text-amber-300" />
                    )}
                    <span>{isSavingContent ? 'Saving...' : 'Save & Publish'}</span>
                  </button>
                </div>
              </div>

              {/* Sub-Tabs Selector */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 text-xs">
                {[
                  { id: 'hero', label: `Hero Slider (${draftContent.heroSlides?.length || 0})`, icon: Sparkles },
                  { id: 'banners', label: 'Promo Banners (6)', icon: Layers },
                  { id: 'about', label: 'About Story & Pillars', icon: ShieldCheck },
                  { id: 'contact', label: 'Contact & Support Hotline', icon: Phone },
                ].map(tab => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setContentSubTab(tab.id as any)}
                      className={`px-3.5 py-2 rounded-xl font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-2 ${contentSubTab === tab.id
                        ? 'bg-gradient-to-r from-[#1E0B36] to-purple-900 text-white shadow-xs'
                        : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80 hover:text-slate-900'
                        }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* SUBTAB 1: HERO SLIDER */}
              {contentSubTab === 'hero' && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <div>
                      <h4 className="font-extrabold text-sm text-slate-900">Hero Carousel Slides</h4>
                      <p className="text-xs text-slate-500">
                        Top banner carousel slides rotated automatically on the storefront homepage.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const newSlide: HeroSlide = {
                          id: Date.now(),
                          title: 'New Featured Promotion',
                          subtitle: 'Handcrafted in Ghana',
                          description: 'Discover luxury shea butter and bespoke gift hampers made with care.',
                          buttonText: 'Shop Now',
                          buttonLink: '/shop',
                          image: 'https://images.unsplash.com/photo-1608248597359-0a6f875e5270?w=1600&auto=format&fit=crop&q=80',
                          tag: 'New Season'
                        };
                        setDraftContent(prev => ({
                          ...prev,
                          heroSlides: [newSlide, ...prev.heroSlides]
                        }));
                      }}
                      className="px-3 py-1.5 bg-purple-50 hover:bg-purple-100 text-[#581C87] border border-purple-200 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Slide</span>
                    </button>
                  </div>

                  <div className="space-y-4">
                    {draftContent.heroSlides.map((slide, idx) => (
                      <div
                        key={slide.id || idx}
                        className="p-5 rounded-2xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 transition-all space-y-4"
                      >
                        <div className="flex items-center justify-between border-b border-slate-200/60 pb-3">
                          <div className="flex items-center gap-2">
                            <span className="w-6 h-6 rounded-lg bg-[#581C87] text-white text-xs font-black flex items-center justify-center">
                              {idx + 1}
                            </span>
                            <span className="font-black text-xs text-slate-900">{slide.title || 'Untitled Slide'}</span>
                            {slide.tag && (
                              <span className="text-[10px] bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded-full">
                                {slide.tag}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={draftContent.heroSlides.length <= 1}
                            onClick={() => {
                              if (draftContent.heroSlides.length <= 1) {
                                addToast('At least one hero slide is required.', 'warning');
                                return;
                              }
                              setDraftContent(prev => ({
                                ...prev,
                                heroSlides: prev.heroSlides.filter((_, i) => i !== idx)
                              }));
                            }}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                            title="Delete slide"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          <div className="md:col-span-1 space-y-2">
                            <label className="text-[11px] font-bold text-slate-700 flex items-center justify-between">
                              <span>Slide Photo</span>
                              <span className="text-[10px] text-purple-700 font-medium">Device Upload</span>
                            </label>

                            <div className="h-32 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 flex items-center justify-center relative">
                              <img
                                src={slide.image}
                                alt={slide.title}
                                className="w-full h-full object-cover"
                                onError={(e: any) => {
                                  e.target.src = 'https://images.unsplash.com/photo-1608248597359-0a6f875e5270?w=800';
                                }}
                              />
                            </div>

                            <div className="space-y-1.5">
                              <label className="w-full py-2 px-3 bg-[#581C87] hover:bg-[#4C1D95] text-white rounded-xl text-xs font-bold cursor-pointer transition-colors flex items-center justify-center gap-1.5 shadow-2xs">
                                <Upload className="w-3.5 h-3.5 text-amber-300" />
                                <span>Upload Photo from Device</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={e => {
                                    const file = e.target.files?.[0];
                                    if (file) handleHeroSlideUpload(file, idx);
                                    e.target.value = '';
                                  }}
                                />
                              </label>

                              {mediaItems.length > 0 && (
                                <select
                                  onChange={e => {
                                    if (e.target.value) {
                                      const val = e.target.value;
                                      setDraftContent(prev => {
                                        const slides = [...prev.heroSlides];
                                        slides[idx] = { ...slides[idx], image: val };
                                        return { ...prev, heroSlides: slides };
                                      });
                                    }
                                  }}
                                  className="w-full p-1.5 bg-white rounded-xl text-[11px] border border-slate-200 text-slate-600 cursor-pointer"
                                >
                                  <option value="">Or pick from Picture Library...</option>
                                  {mediaItems.map(m => (
                                    <option key={m.id} value={m.url}>
                                      {m.title} ({m.category})
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          </div>

                          <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                            <div className="space-y-1">
                              <label className="text-[11px] font-bold text-slate-600 block">Main Headline</label>
                              <input
                                type="text"
                                value={slide.title}
                                onChange={e => {
                                  const val = e.target.value;
                                  setDraftContent(prev => {
                                    const slides = [...prev.heroSlides];
                                    slides[idx] = { ...slides[idx], title: val };
                                    return { ...prev, heroSlides: slides };
                                  });
                                }}
                                className="w-full p-2 bg-white rounded-xl text-xs border border-slate-200 focus:outline-none focus:border-[#581C87]"
                              />
                            </div>

                            <div className="space-y-1">
                              <label className="text-[11px] font-bold text-slate-600 block">Tagline / Subtitle</label>
                              <input
                                type="text"
                                value={slide.subtitle || ''}
                                onChange={e => {
                                  const val = e.target.value;
                                  setDraftContent(prev => {
                                    const slides = [...prev.heroSlides];
                                    slides[idx] = { ...slides[idx], subtitle: val };
                                    return { ...prev, heroSlides: slides };
                                  });
                                }}
                                className="w-full p-2 bg-white rounded-xl text-xs border border-slate-200 focus:outline-none focus:border-[#581C87]"
                              />
                            </div>

                            <div className="sm:col-span-2 space-y-1">
                              <label className="text-[11px] font-bold text-slate-600 block">Description Text</label>
                              <textarea
                                rows={2}
                                value={slide.description}
                                onChange={e => {
                                  const val = e.target.value;
                                  setDraftContent(prev => {
                                    const slides = [...prev.heroSlides];
                                    slides[idx] = { ...slides[idx], description: val };
                                    return { ...prev, heroSlides: slides };
                                  });
                                }}
                                className="w-full p-2 bg-white rounded-xl text-xs border border-slate-200 focus:outline-none focus:border-[#581C87]"
                              />
                            </div>

                            <div className="space-y-1">
                              <label className="text-[11px] font-bold text-slate-600 block">CTA Button Label</label>
                              <input
                                type="text"
                                value={slide.buttonText}
                                onChange={e => {
                                  const val = e.target.value;
                                  setDraftContent(prev => {
                                    const slides = [...prev.heroSlides];
                                    slides[idx] = { ...slides[idx], buttonText: val };
                                    return { ...prev, heroSlides: slides };
                                  });
                                }}
                                className="w-full p-2 bg-white rounded-xl text-xs border border-slate-200 focus:outline-none focus:border-[#581C87]"
                              />
                            </div>

                            <div className="space-y-1">
                              <label className="text-[11px] font-bold text-slate-600 block">Button Destination Link</label>
                              <input
                                type="text"
                                value={slide.buttonLink}
                                onChange={e => {
                                  const val = e.target.value;
                                  setDraftContent(prev => {
                                    const slides = [...prev.heroSlides];
                                    slides[idx] = { ...slides[idx], buttonLink: val };
                                    return { ...prev, heroSlides: slides };
                                  });
                                }}
                                className="w-full p-2 bg-white rounded-xl text-xs border border-slate-200 focus:outline-none focus:border-[#581C87]"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* SUBTAB 2: PROMOTIONAL BANNERS */}
              {contentSubTab === 'banners' && (
                <div className="space-y-8">
                  {/* Category 4 Dual Banners */}
                  <div className="space-y-4">
                    <div>
                      <h4 className="font-extrabold text-sm text-slate-900">Dual Campaign Banners (Top Half Grid)</h4>
                      <p className="text-xs text-slate-500">
                        The two featured promotional banners displayed side-by-side on the homepage.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {draftContent.c4Banners.map((banner, idx) => (
                        <div key={banner.id || idx} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-3">
                          <span className="font-bold text-xs text-[#581C87] block">Banner #{idx + 1}</span>
                          <div className="space-y-2 text-xs">
                            <div>
                              <label className="text-[11px] font-bold text-slate-600 block">Top Tag / Subtitle</label>
                              <input
                                type="text"
                                value={banner.subtitle}
                                onChange={e => {
                                  const val = e.target.value;
                                  setDraftContent(prev => {
                                    const banners = [...prev.c4Banners];
                                    banners[idx] = { ...banners[idx], subtitle: val };
                                    return { ...prev, c4Banners: banners };
                                  });
                                }}
                                className="w-full p-2 bg-white rounded-xl border border-slate-200 focus:outline-none focus:border-[#581C87]"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-bold text-slate-600 block">Banner Title</label>
                              <input
                                type="text"
                                value={banner.title}
                                onChange={e => {
                                  const val = e.target.value;
                                  setDraftContent(prev => {
                                    const banners = [...prev.c4Banners];
                                    banners[idx] = { ...banners[idx], title: val };
                                    return { ...prev, c4Banners: banners };
                                  });
                                }}
                                className="w-full p-2 bg-white rounded-xl border border-slate-200 focus:outline-none focus:border-[#581C87]"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-bold text-slate-600 block">Price Highlight / Tag</label>
                              <input
                                type="text"
                                value={banner.price || ''}
                                onChange={e => {
                                  const val = e.target.value;
                                  setDraftContent(prev => {
                                    const banners = [...prev.c4Banners];
                                    banners[idx] = { ...banners[idx], price: val };
                                    return { ...prev, c4Banners: banners };
                                  });
                                }}
                                className="w-full p-2 bg-white rounded-xl border border-slate-200 focus:outline-none focus:border-[#581C87]"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-bold text-slate-600 block">Button Text</label>
                              <input
                                type="text"
                                value={banner.buttonText}
                                onChange={e => {
                                  const val = e.target.value;
                                  setDraftContent(prev => {
                                    const banners = [...prev.c4Banners];
                                    banners[idx] = { ...banners[idx], buttonText: val };
                                    return { ...prev, c4Banners: banners };
                                  });
                                }}
                                className="w-full p-2 bg-white rounded-xl border border-slate-200 focus:outline-none focus:border-[#581C87]"
                              />
                            </div>
                            <div className="space-y-2 pt-2 border-t border-slate-200/60">
                              <label className="text-[11px] font-bold text-slate-700 flex items-center justify-between">
                                <span>Banner Photo</span>
                                <span className="text-[10px] text-purple-700 font-medium">Device Upload</span>
                              </label>

                              <div className="h-28 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 flex items-center justify-center">
                                <img
                                  src={banner.image}
                                  alt={banner.title}
                                  className="w-full h-full object-cover"
                                  onError={(e: any) => {
                                    e.target.src = 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=800';
                                  }}
                                />
                              </div>

                              <div className="space-y-1.5">
                                <label className="w-full py-1.5 px-3 bg-[#581C87] hover:bg-[#4C1D95] text-white rounded-xl text-xs font-bold cursor-pointer transition-colors flex items-center justify-center gap-1.5 shadow-2xs">
                                  <Upload className="w-3.5 h-3.5 text-amber-300" />
                                  <span>Upload Photo from Device</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={e => {
                                      const file = e.target.files?.[0];
                                      if (file) handleC4BannerUpload(file, idx);
                                      e.target.value = '';
                                    }}
                                  />
                                </label>

                                {mediaItems.length > 0 && (
                                  <select
                                    onChange={e => {
                                      if (e.target.value) {
                                        const val = e.target.value;
                                        setDraftContent(prev => {
                                          const banners = [...prev.c4Banners];
                                          banners[idx] = { ...banners[idx], image: val };
                                          return { ...prev, c4Banners: banners };
                                        });
                                      }
                                    }}
                                    className="w-full p-1.5 bg-white rounded-xl text-[11px] border border-slate-200 text-slate-600 cursor-pointer"
                                  >
                                    <option value="">Or pick from Picture Library...</option>
                                    {mediaItems.map(m => (
                                      <option key={m.id} value={m.url}>
                                        {m.title}
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Wide Banner (c6Banner) */}
                  <div className="space-y-4 pt-4 border-t border-slate-100">
                    <div>
                      <h4 className="font-extrabold text-sm text-slate-900">Wide Strip Campaign Banner</h4>
                      <p className="text-xs text-slate-500">
                        The full-width middle section banner highlighting featured collections or discounts.
                      </p>
                    </div>

                    <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-slate-600 block">Subtitle</label>
                          <input
                            type="text"
                            value={draftContent.c6Banner.subtitle}
                            onChange={e => {
                              const val = e.target.value;
                              setDraftContent(prev => ({
                                ...prev,
                                c6Banner: { ...prev.c6Banner, subtitle: val }
                              }));
                            }}
                            className="w-full p-2 bg-white rounded-xl border border-slate-200 focus:outline-none focus:border-[#581C87]"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-slate-600 block">Headline Title</label>
                          <input
                            type="text"
                            value={draftContent.c6Banner.title}
                            onChange={e => {
                              const val = e.target.value;
                              setDraftContent(prev => ({
                                ...prev,
                                c6Banner: { ...prev.c6Banner, title: val }
                              }));
                            }}
                            className="w-full p-2 bg-white rounded-xl border border-slate-200 focus:outline-none focus:border-[#581C87]"
                          />
                        </div>

                        <div className="sm:col-span-2 space-y-1">
                          <label className="text-[11px] font-bold text-slate-600 block">Description</label>
                          <textarea
                            rows={2}
                            value={draftContent.c6Banner.description || ''}
                            onChange={e => {
                              const val = e.target.value;
                              setDraftContent(prev => ({
                                ...prev,
                                c6Banner: { ...prev.c6Banner, description: val }
                              }));
                            }}
                            className="w-full p-2 bg-white rounded-xl border border-slate-200 focus:outline-none focus:border-[#581C87]"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-slate-600 block">Button Text</label>
                          <input
                            type="text"
                            value={draftContent.c6Banner.buttonText}
                            onChange={e => {
                              const val = e.target.value;
                              setDraftContent(prev => ({
                                ...prev,
                                c6Banner: { ...prev.c6Banner, buttonText: val }
                              }));
                            }}
                            className="w-full p-2 bg-white rounded-xl border border-slate-200 focus:outline-none focus:border-[#581C87]"
                          />
                        </div>

                        <div className="sm:col-span-2 space-y-2 pt-2 border-t border-slate-200/60">
                          <label className="text-[11px] font-bold text-slate-700 flex items-center justify-between">
                            <span>Wide Banner Photo</span>
                            <span className="text-[10px] text-purple-700 font-medium">Device Upload</span>
                          </label>

                          <div className="h-32 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 flex items-center justify-center">
                            <img
                              src={draftContent.c6Banner.image}
                              alt={draftContent.c6Banner.title}
                              className="w-full h-full object-cover"
                              onError={(e: any) => {
                                e.target.src = 'https://images.unsplash.com/photo-1547887537-6158d64c35b3?w=1600';
                              }}
                            />
                          </div>

                          <div className="flex flex-col sm:flex-row items-center gap-2">
                            <label className="flex-1 w-full py-2 px-3 bg-[#581C87] hover:bg-[#4C1D95] text-white rounded-xl text-xs font-bold cursor-pointer transition-colors flex items-center justify-center gap-1.5 shadow-2xs">
                              <Upload className="w-3.5 h-3.5 text-amber-300" />
                              <span>Upload Wide Photo from Device</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={e => {
                                  const file = e.target.files?.[0];
                                  if (file) handleC6BannerUpload(file);
                                  e.target.value = '';
                                }}
                              />
                            </label>

                            {mediaItems.length > 0 && (
                              <select
                                onChange={e => {
                                  if (e.target.value) {
                                    const val = e.target.value;
                                    setDraftContent(prev => ({
                                      ...prev,
                                      c6Banner: { ...prev.c6Banner, image: val }
                                    }));
                                  }
                                }}
                                className="w-full sm:w-auto p-2 bg-white rounded-xl text-[11px] border border-slate-200 text-slate-600 cursor-pointer"
                              >
                                <option value="">Or pick from Picture Library...</option>
                                {mediaItems.map(m => (
                                  <option key={m.id} value={m.url}>
                                    {m.title}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Triple Banners (c8Banners) */}
                  <div className="space-y-4 pt-4 border-t border-slate-100">
                    <div>
                      <h4 className="font-extrabold text-sm text-slate-900">Triple Highlight Banners (Bottom 3 Grid)</h4>
                      <p className="text-xs text-slate-500">
                        Three promotional banners highlighting Gift Sets, Fragrances, and Organic Shea.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {draftContent.c8Banners.map((banner, idx) => (
                        <div key={banner.id || idx} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-3">
                          <span className="font-bold text-xs text-[#581C87] block">Card #{idx + 1}</span>
                          <div className="space-y-2 text-xs">
                            <div>
                              <label className="text-[11px] font-bold text-slate-600 block">Subtitle</label>
                              <input
                                type="text"
                                value={banner.subtitle}
                                onChange={e => {
                                  const val = e.target.value;
                                  setDraftContent(prev => {
                                    const banners = [...prev.c8Banners];
                                    banners[idx] = { ...banners[idx], subtitle: val };
                                    return { ...prev, c8Banners: banners };
                                  });
                                }}
                                className="w-full p-2 bg-white rounded-xl border border-slate-200 focus:outline-none focus:border-[#581C87]"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-bold text-slate-600 block">Title</label>
                              <input
                                type="text"
                                value={banner.title}
                                onChange={e => {
                                  const val = e.target.value;
                                  setDraftContent(prev => {
                                    const banners = [...prev.c8Banners];
                                    banners[idx] = { ...banners[idx], title: val };
                                    return { ...prev, c8Banners: banners };
                                  });
                                }}
                                className="w-full p-2 bg-white rounded-xl border border-slate-200 focus:outline-none focus:border-[#581C87]"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-bold text-slate-600 block">Button Text</label>
                              <input
                                type="text"
                                value={banner.buttonText}
                                onChange={e => {
                                  const val = e.target.value;
                                  setDraftContent(prev => {
                                    const banners = [...prev.c8Banners];
                                    banners[idx] = { ...banners[idx], buttonText: val };
                                    return { ...prev, c8Banners: banners };
                                  });
                                }}
                                className="w-full p-2 bg-white rounded-xl border border-slate-200 focus:outline-none focus:border-[#581C87]"
                              />
                            </div>
                            <div className="space-y-2 pt-2 border-t border-slate-200/60">
                              <label className="text-[11px] font-bold text-slate-700 flex items-center justify-between">
                                <span>Card Photo</span>
                                <span className="text-[10px] text-purple-700 font-medium">Device Upload</span>
                              </label>

                              <div className="h-28 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 flex items-center justify-center">
                                <img
                                  src={banner.image}
                                  alt={banner.title}
                                  className="w-full h-full object-cover"
                                  onError={(e: any) => {
                                    e.target.src = 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=800';
                                  }}
                                />
                              </div>

                              <div className="space-y-1.5">
                                <label className="w-full py-1.5 px-3 bg-[#581C87] hover:bg-[#4C1D95] text-white rounded-xl text-xs font-bold cursor-pointer transition-colors flex items-center justify-center gap-1.5 shadow-2xs">
                                  <Upload className="w-3.5 h-3.5 text-amber-300" />
                                  <span>Upload Photo from Device</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={e => {
                                      const file = e.target.files?.[0];
                                      if (file) handleC8BannerUpload(file, idx);
                                      e.target.value = '';
                                    }}
                                  />
                                </label>

                                {mediaItems.length > 0 && (
                                  <select
                                    onChange={e => {
                                      if (e.target.value) {
                                        const val = e.target.value;
                                        setDraftContent(prev => {
                                          const banners = [...prev.c8Banners];
                                          banners[idx] = { ...banners[idx], image: val };
                                          return { ...prev, c8Banners: banners };
                                        });
                                      }
                                    }}
                                    className="w-full p-1.5 bg-white rounded-xl text-[11px] border border-slate-200 text-slate-600 cursor-pointer"
                                  >
                                    <option value="">Or pick from Picture Library...</option>
                                    {mediaItems.map(m => (
                                      <option key={m.id} value={m.url}>
                                        {m.title}
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* SUBTAB 3: ABOUT PAGE STORY */}
              {contentSubTab === 'about' && (
                <div className="space-y-6">
                  <div>
                    <h4 className="font-extrabold text-sm text-slate-900">About Packed by Dolyn Brand Story</h4>
                    <p className="text-xs text-slate-500">
                      Edit the brand history, mission statement, pillars, and founder executive quote on the About page.
                    </p>
                  </div>

                  <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-600 block">Badge Label</label>
                        <input
                          type="text"
                          value={draftContent.about.badge}
                          onChange={e => {
                            const val = e.target.value;
                            setDraftContent(prev => ({
                              ...prev,
                              about: { ...prev.about, badge: val }
                            }));
                          }}
                          className="w-full p-2 bg-white rounded-xl border border-slate-200 focus:outline-none focus:border-[#581C87]"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-600 block">Page Title</label>
                        <input
                          type="text"
                          value={draftContent.about.title}
                          onChange={e => {
                            const val = e.target.value;
                            setDraftContent(prev => ({
                              ...prev,
                              about: { ...prev.about, title: val }
                            }));
                          }}
                          className="w-full p-2 bg-white rounded-xl border border-slate-200 focus:outline-none focus:border-[#581C87]"
                        />
                      </div>

                      <div className="sm:col-span-2 space-y-1">
                        <label className="text-[11px] font-bold text-slate-600 block">Company Introduction</label>
                        <textarea
                          rows={3}
                          value={draftContent.about.intro}
                          onChange={e => {
                            const val = e.target.value;
                            setDraftContent(prev => ({
                              ...prev,
                              about: { ...prev.about, intro: val }
                            }));
                          }}
                          className="w-full p-2 bg-white rounded-xl border border-slate-200 focus:outline-none focus:border-[#581C87]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* 4 Stats */}
                  <div className="space-y-3 pt-2">
                    <h5 className="font-extrabold text-xs text-slate-900">Key Statistics Cards</h5>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                      {draftContent.about.stats.map((stat, idx) => (
                        <div key={idx} className="p-3 bg-white rounded-xl border border-slate-200 space-y-2">
                          <span className="text-[10px] font-bold text-slate-400 block uppercase">Stat #{idx + 1}</span>
                          <div>
                            <label className="text-[10px] text-slate-500 block">Value / Figure</label>
                            <input
                              type="text"
                              value={stat.value}
                              onChange={e => {
                                const val = e.target.value;
                                setDraftContent(prev => {
                                  const stats = [...prev.about.stats];
                                  stats[idx] = { ...stats[idx], value: val };
                                  return { ...prev, about: { ...prev.about, stats } };
                                });
                              }}
                              className="w-full p-1.5 bg-slate-50 rounded-lg border border-slate-200 font-bold"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] text-slate-500 block">Label</label>
                            <input
                              type="text"
                              value={stat.label}
                              onChange={e => {
                                const val = e.target.value;
                                setDraftContent(prev => {
                                  const stats = [...prev.about.stats];
                                  stats[idx] = { ...stats[idx], label: val };
                                  return { ...prev, about: { ...prev.about, stats } };
                                });
                              }}
                              className="w-full p-1.5 bg-slate-50 rounded-lg border border-slate-200"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 3 Pillars */}
                  <div className="space-y-3 pt-2">
                    <h5 className="font-extrabold text-xs text-slate-900">Core Business Pillars</h5>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                      {draftContent.about.pillars.map((pillar, idx) => (
                        <div key={idx} className="p-4 bg-white rounded-xl border border-slate-200 space-y-2">
                          <span className="text-[10px] font-bold text-[#581C87] block uppercase">Pillar #{idx + 1}</span>
                          <div>
                            <label className="text-[10px] text-slate-500 block">Title</label>
                            <input
                              type="text"
                              value={pillar.title}
                              onChange={e => {
                                const val = e.target.value;
                                setDraftContent(prev => {
                                  const pillars = [...prev.about.pillars];
                                  pillars[idx] = { ...pillars[idx], title: val };
                                  return { ...prev, about: { ...prev.about, pillars } };
                                });
                              }}
                              className="w-full p-1.5 bg-slate-50 rounded-lg border border-slate-200 font-bold"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] text-slate-500 block">Description</label>
                            <textarea
                              rows={3}
                              value={pillar.description}
                              onChange={e => {
                                const val = e.target.value;
                                setDraftContent(prev => {
                                  const pillars = [...prev.about.pillars];
                                  pillars[idx] = { ...pillars[idx], description: val };
                                  return { ...prev, about: { ...prev.about, pillars } };
                                });
                              }}
                              className="w-full p-1.5 bg-slate-50 rounded-lg border border-slate-200"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Founder Profile */}
                  <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-4 pt-4">
                    <h5 className="font-extrabold text-xs text-slate-900">Founder & Executive Bio</h5>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-600 block">Founder Title / Label</label>
                        <input
                          type="text"
                          value={draftContent.about.founderLabel}
                          onChange={e => {
                            const val = e.target.value;
                            setDraftContent(prev => ({
                              ...prev,
                              about: { ...prev.about, founderLabel: val }
                            }));
                          }}
                          className="w-full p-2 bg-white rounded-xl border border-slate-200"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-600 block">Full Name</label>
                        <input
                          type="text"
                          value={draftContent.about.founderName}
                          onChange={e => {
                            const val = e.target.value;
                            setDraftContent(prev => ({
                              ...prev,
                              about: { ...prev.about, founderName: val }
                            }));
                          }}
                          className="w-full p-2 bg-white rounded-xl border border-slate-200 font-bold"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-600 block">Initials</label>
                        <input
                          type="text"
                          value={draftContent.about.founderInitials}
                          onChange={e => {
                            const val = e.target.value;
                            setDraftContent(prev => ({
                              ...prev,
                              about: { ...prev.about, founderInitials: val }
                            }));
                          }}
                          className="w-full p-2 bg-white rounded-xl border border-slate-200"
                        />
                      </div>

                      <div className="sm:col-span-3 space-y-1">
                        <label className="text-[11px] font-bold text-slate-600 block">Founder Quote</label>
                        <textarea
                          rows={3}
                          value={draftContent.about.founderQuote}
                          onChange={e => {
                            const val = e.target.value;
                            setDraftContent(prev => ({
                              ...prev,
                              about: { ...prev.about, founderQuote: val }
                            }));
                          }}
                          className="w-full p-2 bg-white rounded-xl border border-slate-200"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* SUBTAB 4: CONTACT & SUPPORT HOTLINE */}
              {contentSubTab === 'contact' && (
                <div className="space-y-6">
                  <div>
                    <h4 className="font-extrabold text-sm text-slate-900">Direct Contact & Customer Support Details</h4>
                    <p className="text-xs text-slate-500">
                      These details are used site-wide: in the header, mobile menu, footer, order receipts, and WhatsApp routing.
                    </p>
                  </div>

                  <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 text-xs">
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-600 block">Primary Phone / Hotline</label>
                        <input
                          type="text"
                          value={draftContent.contact.phone}
                          onChange={e => {
                            const val = e.target.value;
                            setDraftContent(prev => ({
                              ...prev,
                              contact: { ...prev.contact, phone: val }
                            }));
                          }}
                          className="w-full p-2 bg-white rounded-xl border border-slate-200 font-bold focus:border-[#581C87]"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-600 block">WhatsApp Digits (with country code)</label>
                        <input
                          type="text"
                          value={draftContent.contact.whatsapp}
                          onChange={e => {
                            const val = e.target.value;
                            setDraftContent(prev => ({
                              ...prev,
                              contact: { ...prev.contact, whatsapp: val }
                            }));
                          }}
                          placeholder="233244149464"
                          className="w-full p-2 bg-white rounded-xl border border-slate-200 focus:border-[#581C87]"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-600 block">WhatsApp Display Text</label>
                        <input
                          type="text"
                          value={draftContent.contact.whatsappDisplay}
                          onChange={e => {
                            const val = e.target.value;
                            setDraftContent(prev => ({
                              ...prev,
                              contact: { ...prev.contact, whatsappDisplay: val }
                            }));
                          }}
                          placeholder="+233 24 414 9464"
                          className="w-full p-2 bg-white rounded-xl border border-slate-200 focus:border-[#581C87]"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-600 block">Official Support Email</label>
                        <input
                          type="email"
                          value={draftContent.contact.email}
                          onChange={e => {
                            const val = e.target.value;
                            setDraftContent(prev => ({
                              ...prev,
                              contact: { ...prev.contact, email: val }
                            }));
                          }}
                          className="w-full p-2 bg-white rounded-xl border border-slate-200 focus:border-[#581C87]"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-600 block">Primary Contact Person</label>
                        <input
                          type="text"
                          value={draftContent.contact.primaryContactName}
                          onChange={e => {
                            const val = e.target.value;
                            setDraftContent(prev => ({
                              ...prev,
                              contact: { ...prev.contact, primaryContactName: val }
                            }));
                          }}
                          className="w-full p-2 bg-white rounded-xl border border-slate-200 focus:border-[#581C87]"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-600 block">Operating Hours</label>
                        <input
                          type="text"
                          value={draftContent.contact.hours}
                          onChange={e => {
                            const val = e.target.value;
                            setDraftContent(prev => ({
                              ...prev,
                              contact: { ...prev.contact, hours: val }
                            }));
                          }}
                          className="w-full p-2 bg-white rounded-xl border border-slate-200 focus:border-[#581C87]"
                        />
                      </div>

                      <div className="sm:col-span-2 space-y-1">
                        <label className="text-[11px] font-bold text-slate-600 block">Full Physical Address</label>
                        <input
                          type="text"
                          value={draftContent.contact.addressLine1}
                          onChange={e => {
                            const val = e.target.value;
                            setDraftContent(prev => ({
                              ...prev,
                              contact: { ...prev.contact, addressLine1: val }
                            }));
                          }}
                          className="w-full p-2 bg-white rounded-xl border border-slate-200 focus:border-[#581C87]"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-600 block">Short Location Label</label>
                        <input
                          type="text"
                          value={draftContent.contact.addressShort}
                          onChange={e => {
                            const val = e.target.value;
                            setDraftContent(prev => ({
                              ...prev,
                              contact: { ...prev.contact, addressShort: val }
                            }));
                          }}
                          className="w-full p-2 bg-white rounded-xl border border-slate-200 focus:border-[#581C87]"
                        />
                      </div>

                      <div className="sm:col-span-3 space-y-1">
                        <label className="text-[11px] font-bold text-slate-600 block">Shipping / Courier Note</label>
                        <input
                          type="text"
                          value={draftContent.contact.addressNote}
                          onChange={e => {
                            const val = e.target.value;
                            setDraftContent(prev => ({
                              ...prev,
                              contact: { ...prev.contact, addressNote: val }
                            }));
                          }}
                          className="w-full p-2 bg-white rounded-xl border border-slate-200 focus:border-[#581C87]"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Bottom Sticky Action Bar */}
              <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="text-slate-400 font-medium">
                  Changes sync immediately to local browser storage & cloud Supabase database.
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetDraftContent}
                    className="px-3.5 py-2 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl font-bold cursor-pointer transition-colors"
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveDraftContent}
                    disabled={isSavingContent}
                    className="px-5 py-2 bg-[#581C87] hover:bg-[#4C1D95] text-white rounded-xl font-black transition-all shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95"
                  >
                    {isSavingContent ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-300" />
                    ) : (
                      <Check className="w-3.5 h-3.5 text-amber-300" />
                    )}
                    <span>{isSavingContent ? 'Saving...' : 'Save & Publish All Content'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* =========================================================================
          MODAL 0: CREATE / EDIT CATEGORY
         ========================================================================= */}
      {isCategoryModalOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-xs animate-fade-in">
          <form
            onSubmit={handleSaveCategory}
            className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border border-purple-200 space-y-4 text-xs"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h4 className="font-extrabold text-base text-slate-950">
                {editingCategoryId ? 'Edit Category' : 'Create New Category'}
              </h4>
              <button
                type="button"
                onClick={() => setIsCategoryModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block font-bold mb-1">Category Title *</label>
              <input
                type="text"
                required
                placeholder="e.g. Haircare & Scalp Oils"
                value={catFormTitle}
                onChange={e => setCatFormTitle(e.target.value)}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-[#581C87]"
              />
            </div>

            {/* Cover Photo */}
            <div>
              <label className="block font-bold mb-1">Category Cover Icon / Photo</label>
              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-xl border border-slate-200 overflow-hidden bg-slate-100 shrink-0">
                  <img src={catFormIcon} alt="Preview" className="w-full h-full object-cover" />
                </div>
                <div className="flex-1 space-y-1.5">
                  <input
                    type="file"
                    accept="image/*"
                    ref={catFileInputRef}
                    onChange={handleCatIconUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => catFileInputRef.current?.click()}
                    disabled={isUploadingCatIcon}
                    className="px-3 py-1.5 bg-[#581C87] hover:bg-[#4C1D95] text-white rounded-lg font-bold text-[11px] cursor-pointer shadow-2xs flex items-center gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5 text-amber-300" />
                    <span>{isUploadingCatIcon ? 'Compressing...' : 'Upload Cover Photo from Device'}</span>
                  </button>
                  <p className="text-[10px] text-slate-400">
                    Auto-compressed to ~65KB. No image URL needed.
                  </p>
                </div>
              </div>
            </div>

            <div>
              <label className="block font-bold mb-1">Description</label>
              <textarea
                rows={2}
                placeholder="Brief summary of products in this collection..."
                value={catFormDesc}
                onChange={e => setCatFormDesc(e.target.value)}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsCategoryModalOpen(false)}
                className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-[#581C87] hover:bg-[#4C1D95] text-white font-black rounded-xl cursor-pointer shadow-xs"
              >
                {editingCategoryId ? 'Update Category' : 'Create Category'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =========================================================================
          MODAL 1: ADD / EDIT PRODUCT FORM
         ========================================================================= */}
      {isProductModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-fade-in overflow-y-auto">
          <div
            className="bg-white rounded-3xl max-w-2xl w-full p-5 sm:p-7 shadow-2xl border border-purple-200 my-auto text-xs max-h-[90vh] overflow-y-auto space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base sm:text-lg font-black text-slate-950">
                  {editingProductId ? 'Edit Product Offering' : 'Create New Product Offering'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Add or update pictures, pricing, and category.
                </p>
              </div>
              <button
                onClick={() => setIsProductModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-4">
              {/* Picture Management Section */}
              <div className="p-4 bg-purple-50/60 rounded-2xl border border-purple-200 space-y-3">
                <span className="block font-bold text-[#581C87]">Product Picture *</span>

                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <div className="w-24 h-24 rounded-xl border-2 border-white shadow-md overflow-hidden bg-slate-100 shrink-0">
                    <img
                      src={formImage}
                      alt="Product preview"
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="space-y-2 flex-1 w-full">
                    <input
                      type="file"
                      accept="image/*"
                      ref={formFileInputRef}
                      onChange={handleProductFormImageUpload}
                      className="hidden"
                    />

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => formFileInputRef.current?.click()}
                        disabled={isUploadingInForm}
                        className="px-3 py-2 bg-[#581C87] hover:bg-[#4C1D95] text-white rounded-xl font-bold transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{isUploadingInForm ? 'Compressing...' : 'Upload from Device'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsImagePickerOpen(true)}
                        className="px-3 py-2 bg-white hover:bg-purple-100 text-[#581C87] border border-purple-300 rounded-xl font-bold transition-all cursor-pointer flex items-center gap-1.5"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>Pick from Category Gallery</span>
                      </button>
                    </div>

                    <p className="text-[10px] text-slate-400 pt-0.5">
                      Upload from phone or computer. Image automatically compressed for fast loading.
                    </p>
                  </div>
                </div>
              </div>

              {/* Core Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Product Title *</label>
                  <input
                    type="text"
                    required
                    value={formTitle}
                    onChange={e => setFormTitle(e.target.value)}
                    placeholder="e.g. 250ml Whipped Shea Butter with Lavender"
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-xs"
                  />
                </div>

                <div>
                  <label className="block font-bold mb-1">Category *</label>
                  <select
                    value={formCategory}
                    onChange={e => setFormCategory(e.target.value)}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-[#581C87]"
                  >
                    {categoryNames.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Pricing & Stock */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold mb-1">Unit Price (GH₵) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={formPrice}
                    onChange={e => setFormPrice(e.target.value)}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-xs font-black text-[#581C87]"
                  />
                </div>

                <div>
                  <label className="block font-bold mb-1">Original Price (GH₵)</label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Optional sale"
                    value={formOriginalPrice}
                    onChange={e => setFormOriginalPrice(e.target.value)}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-xs"
                  />
                </div>

                <div>
                  <label className="block font-bold mb-1">Stock Count *</label>
                  <input
                    type="number"
                    required
                    value={formStock}
                    onChange={e => setFormStock(e.target.value)}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-xs"
                  />
                </div>

                <div>
                  <label className="block font-bold mb-1">Product SKU</label>
                  <input
                    type="text"
                    value={formSku}
                    onChange={e => setFormSku(e.target.value)}
                    placeholder="DOLYN-PR-12"
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-xs"
                  />
                </div>
              </div>

              {/* Special Flags */}
              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formIsPreOrder}
                    onChange={e => setFormIsPreOrder(e.target.checked)}
                    className="rounded text-[#581C87]"
                  />
                  <span className="font-bold text-slate-700">Pre-Order Only (Advance Payment)</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formIsDrug}
                    onChange={e => setFormIsDrug(e.target.checked)}
                    className="rounded text-blue-600"
                  />
                  <span className="font-bold text-blue-900">Pharmaceutical / Essential Healthcare Drug</span>
                </label>
              </div>

              {formIsDrug && (
                <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl space-y-1">
                  <label className="block font-bold text-blue-950">Dosage & Usage Instructions *</label>
                  <input
                    type="text"
                    required={formIsDrug}
                    value={formDosage}
                    onChange={e => setFormDosage(e.target.value)}
                    placeholder="e.g. Dissolve 1 tablet in 200ml cold water once daily after meals."
                    className="w-full p-2 bg-white border border-blue-300 rounded-lg text-xs"
                  />
                </div>
              )}

              {/* Flash Deals & Special Promos */}
              <div className="p-4 bg-gradient-to-r from-rose-50/80 to-amber-50/50 rounded-2xl border border-rose-200/90 space-y-3">
                <label className="flex items-center justify-between cursor-pointer">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={formIsFlashSale}
                      onChange={e => {
                        const checked = e.target.checked;
                        setFormIsFlashSale(checked);
                        if (checked) {
                          if (!formFlashStartDate) setFormFlashStartDate(new Date().toISOString().split('T')[0]);
                          if (!formFlashStartTime) setFormFlashStartTime('00:00');
                          if (!formFlashEndDate) setFormFlashEndDate(new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0]);
                          if (!formFlashEndTime) setFormFlashEndTime('23:59');
                        }
                      }}
                      className="w-4 h-4 rounded text-rose-600 focus:ring-rose-500"
                    />
                    <div className="flex items-center gap-1.5">
                      <Flame className="w-4 h-4 text-rose-600 fill-rose-500" />
                      <span className="font-extrabold text-xs text-rose-950">
                        Include in Flash Deals & Limited-Time Specials
                      </span>
                    </div>
                  </div>
                  {formIsFlashSale && (
                    <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 uppercase tracking-wide">
                      Flash Deal Active
                    </span>
                  )}
                </label>

                {formIsFlashSale && (
                  <div className="pt-2 border-t border-rose-200/60 space-y-3 animate-fade-in">
                    <p className="text-[11px] text-rose-800">
                      Specify the scheduled window. Once the expiration time arrives, this product will automatically stop displaying in Flash Deals on the storefront.
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Start Date *
                        </label>
                        <input
                          type="date"
                          required={formIsFlashSale}
                          value={formFlashStartDate}
                          onChange={e => setFormFlashStartDate(e.target.value)}
                          className="w-full p-2 bg-white border border-rose-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-rose-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Start Time *
                        </label>
                        <input
                          type="time"
                          required={formIsFlashSale}
                          value={formFlashStartTime}
                          onChange={e => setFormFlashStartTime(e.target.value)}
                          className="w-full p-2 bg-white border border-rose-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-rose-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          End Date (Expiration) *
                        </label>
                        <input
                          type="date"
                          required={formIsFlashSale}
                          value={formFlashEndDate}
                          onChange={e => setFormFlashEndDate(e.target.value)}
                          className="w-full p-2 bg-white border border-rose-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-rose-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          End Time (Expiration) *
                        </label>
                        <input
                          type="time"
                          required={formIsFlashSale}
                          value={formFlashEndTime}
                          onChange={e => setFormFlashEndTime(e.target.value)}
                          className="w-full p-2 bg-white border border-rose-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-rose-500"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Description */}
              <div>
                <label className="block font-bold mb-1">Description & Key Ingredients</label>
                <textarea
                  rows={3}
                  value={formDescription}
                  onChange={e => setFormDescription(e.target.value)}
                  placeholder="Describe natural ingredients, aroma notes, benefits, and packaging..."
                  className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-xs"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsProductModalOpen(false)}
                  className="w-full sm:w-auto px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer text-center"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="w-full sm:w-auto px-6 py-2.5 bg-[#581C87] hover:bg-[#4C1D95] text-white font-black rounded-xl shadow-xs cursor-pointer text-center"
                >
                  {editingProductId ? 'Save Product Changes' : 'Publish Product to Store'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 2: IN-FORM CATEGORY PICTURE PICKER
         ========================================================================= */}
      {isImagePickerOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-xs animate-fade-in">
          <div
            className="bg-white rounded-3xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl border border-purple-200 my-auto text-xs max-h-[85vh] overflow-y-auto space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h4 className="text-base font-black text-slate-950">
                  Select Picture for &quot;{formCategory}&quot;
                </h4>
                <p className="text-[11px] text-slate-500">
                  Click any photo to assign it immediately to this product.
                </p>
              </div>
              <button
                onClick={() => setIsImagePickerOpen(false)}
                className="p-1 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 sm:gap-3 max-h-96 overflow-y-auto p-1">
              {mediaItems
                .filter(m => m.category === formCategory || formCategory === 'All')
                .map(media => (
                  <button
                    key={media.id}
                    type="button"
                    onClick={() => {
                      setFormImage(media.url);
                      setIsImagePickerOpen(false);
                      addToast(`Selected "${media.title}"`, 'info');
                    }}
                    className="group text-left border rounded-xl overflow-hidden hover:border-[#581C87] transition-all focus:outline-none focus:ring-2 focus:ring-[#581C87] cursor-pointer"
                  >
                    <div className="aspect-square w-full bg-slate-100 overflow-hidden">
                      <img
                        src={media.url}
                        alt={media.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                    </div>
                    <span className="p-1.5 block text-[10px] font-bold text-slate-700 truncate">
                      {media.title}
                    </span>
                  </button>
                ))}
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsImagePickerOpen(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer"
              >
                Close Gallery
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 3: LIGHTBOX FOR FULL PICTURE VIEW
         ========================================================================= */}
      {previewLightboxImage && (
        <div
          className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in"
          onClick={() => setPreviewLightboxImage(null)}
        >
          <div
            className="relative max-w-xl w-full bg-white rounded-3xl overflow-hidden shadow-2xl p-4 text-xs space-y-3"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div>
                <h4 className="font-extrabold text-sm text-slate-950">{previewLightboxImage.title}</h4>
                <span className="text-[10px] font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded">
                  {previewLightboxImage.category}
                </span>
              </div>
              <button
                onClick={() => setPreviewLightboxImage(null)}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="max-h-[60vh] overflow-hidden rounded-2xl bg-slate-100 flex items-center justify-center">
              <img
                src={previewLightboxImage.url}
                alt={previewLightboxImage.title}
                className="max-h-[60vh] w-auto object-contain"
              />
            </div>

            <div className="flex justify-between items-center pt-2">
              <button
                onClick={() => handleCopyUrl(previewLightboxImage.url)}
                className="px-4 py-2 bg-purple-50 hover:bg-purple-100 text-[#581C87] rounded-xl font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-4 h-4" />
                <span>Copy URL</span>
              </button>

              <button
                onClick={() => {
                  handleOpenAddModal(previewLightboxImage.url, previewLightboxImage.category);
                  setPreviewLightboxImage(null);
                }}
                className="px-5 py-2 bg-[#581C87] hover:bg-[#4C1D95] text-white rounded-xl font-bold cursor-pointer"
              >
                + Create Product with this Picture
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 4: GHANA COURIER DISPATCH WAYBILL / PARCEL MANIFEST
         ========================================================================= */}
      {activeDispatchOrder && (
        <div
          className="fixed inset-0 z-80 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-md animate-fade-in overflow-y-auto"
          onClick={() => setActiveDispatchOrder(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-300 text-slate-900 my-auto space-y-4 print:p-0 print:border-none print:shadow-none"
            onClick={e => e.stopPropagation()}
          >
            {/* Slip Header with authentic Courier look */}
            <div className="border-b-2 border-slate-900 pb-3 flex items-start justify-between">
              <div className="flex items-center gap-3">
                <img
                  src={logo}
                  alt="Packed by Dolyn Official Logo"
                  className="h-16 sm:h-20 w-auto object-contain print:h-20 shrink-0"
                />
                <div>
                  <span className="text-[10px] font-black tracking-widest uppercase bg-slate-900 text-white px-2 py-0.5 rounded">
                    Official Courier Dispatch Manifest
                  </span>
                  <p className="text-[11px] text-slate-600 mt-1">
                    Luxury Handcrafted Shea Butter, Fragrances, Gift Sets & Pharmaceuticals
                  </p>
                </div>
              </div>
              <button
                onClick={() => setActiveDispatchOrder(null)}
                className="p-1 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer print:hidden"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Waybill Code & Simulated Barcode */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
              <div>
                <span className="text-[10px] text-slate-500 uppercase font-bold block">Waybill ID / Tracking</span>
                <strong className="text-base font-mono font-black text-slate-950">{activeDispatchOrder.id}</strong>
                {/* Simulated Courier Barcode */}
                <div className="flex gap-[2px] h-5 mt-1 items-end">
                  {[2, 4, 1, 3, 2, 4, 1, 2, 3, 1, 4, 2, 3, 2, 4, 1, 3, 2, 1, 4, 2].map((w, i) => (
                    <div
                      key={i}
                      className="bg-slate-900 h-full"
                      style={{ width: `${w}px` }}
                    />
                  ))}
                </div>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-slate-500 uppercase font-bold block">Dispatch Priority</span>
                <span className="px-2 py-0.5 bg-purple-100 text-purple-950 font-black rounded text-[11px]">
                  {activeDispatchOrder.deliveryType}
                </span>
              </div>
            </div>

            {/* SENDER & RECIPIENT GRID */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 border border-slate-200 rounded-xl bg-slate-50/50 space-y-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block">
                  FROM (SENDER)
                </span>
                <strong className="text-slate-950 block">{siteContent.contact.primaryContactName}</strong>
                <p className="text-slate-700">Packed by Dolyn</p>
                <p className="font-bold text-[#581C87]">Tel: {siteContent.contact.phone}</p>
                <p className="text-slate-500 text-[10.5px]">Hub: {siteContent.contact.addressShort || 'Accra, Ghana'}</p>
              </div>

              <div className="p-3 border-2 border-slate-900 rounded-xl bg-purple-50/40 space-y-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-purple-900 block">
                  TO (RECIPIENT)
                </span>
                <strong className="text-slate-950 block text-sm">{activeDispatchOrder.customerName}</strong>
                <p className="font-black text-slate-950 text-sm">Tel: {activeDispatchOrder.customerPhone}</p>
                <p className="font-bold text-purple-900 mt-1">{activeDispatchOrder.deliveryRegion}</p>
                <p className="text-slate-700 text-[11px] leading-tight">{activeDispatchOrder.deliveryAddress}</p>
              </div>
            </div>

            {/* PARCEL CONTENTS BREAKDOWN */}
            <div className="p-3 border border-slate-200 rounded-xl space-y-2 text-xs">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block">
                Enclosed Items Manifest
              </span>
              <ul className="space-y-1 divide-y divide-slate-100">
                {activeDispatchOrder.items.map((item, idx) => (
                  <li key={idx} className="pt-1 first:pt-0 flex justify-between">
                    <span className="text-slate-800 font-medium">
                      • {item.quantity}x {item.product.title}
                      {item.selectedSize && ` (${item.selectedSize})`}
                    </span>
                  </li>
                ))}
              </ul>

              {activeDispatchOrder.customNotes && (
                <p className="text-[11px] text-purple-950 bg-purple-50 p-2 rounded-lg font-medium border border-purple-200">
                  Client Custom Note: &quot;{activeDispatchOrder.customNotes}&quot;
                </p>
              )}
            </div>

            {/* PAYMENT VERIFICATION BADGE FOR COURIER */}
            <div className="p-3 bg-emerald-50 border-2 border-emerald-600 rounded-xl text-center space-y-0.5">
              <span className="text-[10px] font-black uppercase tracking-widest text-emerald-800 block">
                COURIER PAYMENT STATUS
              </span>
              <h4 className="text-sm font-black text-emerald-950">
                PAID IN FULL VIA PAYSTACK / MOMO (DO NOT COLLECT CASH)
              </h4>
              <p className="text-[10px] text-emerald-800">
                Total Order Value: <strong>GH₵ {activeDispatchOrder.total.toFixed(2)}</strong> (Verified Online)
                {activeDispatchOrder.paymentRef && (
                  <span className="block font-mono text-[9px] mt-0.5 text-emerald-900 font-bold">
                    Paystack Ref: {activeDispatchOrder.paymentRef}
                  </span>
                )}
              </p>
            </div>

            {/* Warning Notice */}
            <div className="flex items-center gap-2 p-2 bg-amber-50 border border-amber-200 rounded-lg text-[10px] text-amber-900 font-bold">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>FRAGILE COSMETICS & GLASS ESSENTIALS — HANDLE WITH CARE</span>
            </div>

            {/* Slip Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 print:hidden text-xs font-bold">
              <button
                type="button"
                onClick={() => handleCopyWaybillForRider(activeDispatchOrder)}
                className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <Share2 className="w-4 h-4" />
                <span>Copy for WhatsApp Rider</span>
              </button>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 bg-[#1E0B36] hover:bg-[#2E0F54] text-white rounded-xl transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-amber-300" />
                  <span>Print Slip</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveDispatchOrder(null)}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>

  );
};
