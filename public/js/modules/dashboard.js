// =========================================================
// UBM - Dashboard & Gantt Chart Timeline Monitoring Module
// =========================================================

// Helper: Memeriksa apakah order bertipe Jasa / Layanan (Non-BOM)
function isServiceOrder(order) {
  if (!order) return false;
  if (order.quotationId) {
    const quo = (state.quotations || []).find(q => q.id === order.quotationId);
    if (quo) {
      if (quo.quotationType === 'produk') return false;
      if (quo.quotationType === 'jasa') return true;
    }
  }
  if (order.quotationType === 'produk' || order.orderType === 'produk') return false;
  if (order.quotationType === 'jasa' || order.orderType === 'jasa') return true;
  if (order.notes) {
    const lower = order.notes.toLowerCase();
    if (lower.includes('surat penawaran harga (produk)') || lower.includes('[tipe: produk]')) return false;
    if (
      lower.includes('surat penawaran harga (jasa)') ||
      lower.includes('[tipe: jasa]') ||
      lower.includes('tipe penawaran: jasa')
    ) return true;
  }
  return false;
}
window.isServiceOrder = isServiceOrder;

// Helper: Memeriksa apakah project bertipe Jasa
function isProjectService(p) {
  if (!p) return false;
  if (p.orderId) {
    const order = (state.orders || []).find(o => o.id === p.orderId);
    if (order) return isServiceOrder(order);
  }
  if (p.quotationId) {
    const quo = (state.quotations || []).find(q => q.id === p.quotationId);
    if (quo) {
      if (quo.quotationType === 'produk') return false;
      if (quo.quotationType === 'jasa') return true;
    }
  }
  if (p.projectType === 'produk' || p.quotationType === 'produk') return false;
  if (p.projectType === 'jasa' || p.quotationType === 'jasa') return true;
  if (p.notes) {
    const lower = p.notes.toLowerCase();
    if (lower.includes('surat penawaran harga (produk)') || lower.includes('[tipe: produk]')) return false;
    if (
      lower.includes('surat penawaran harga (jasa)') ||
      lower.includes('[tipe: jasa]') ||
      lower.includes('tipe penawaran: jasa')
    ) return true;
  }
  return false;
}
window.isProjectService = isProjectService;

// Segment Switcher: Memisahkan Tampilan Produk & Jasa dalam 1 Halaman Dashboard
function setDashboardSegment(segment) {
  state.dashboardSegment = segment || 'ALL';
  try { localStorage.setItem('ubm_dashboard_segment', state.dashboardSegment); } catch (e) {}

  const btnAll = document.getElementById('btn-dash-segment-all');
  const btnProduct = document.getElementById('btn-dash-segment-product');
  const btnService = document.getElementById('btn-dash-segment-service');
  const secProduct = document.getElementById('dashboard-section-product');
  const secService = document.getElementById('dashboard-section-service');

  const setBtnStyle = (btn, isActive) => {
    if (!btn) return;
    if (isActive) {
      btn.style.background = '#2563eb';
      btn.style.color = '#ffffff';
      btn.style.fontWeight = '700';
    } else {
      btn.style.background = 'transparent';
      btn.style.color = '#475569';
      btn.style.fontWeight = '600';
    }
  };

  setBtnStyle(btnAll, state.dashboardSegment === 'ALL');
  setBtnStyle(btnProduct, state.dashboardSegment === 'PRODUCT');
  setBtnStyle(btnService, state.dashboardSegment === 'SERVICE');

  if (secProduct) {
    secProduct.style.display = (state.dashboardSegment === 'ALL' || state.dashboardSegment === 'PRODUCT') ? 'block' : 'none';
  }
  if (secService) {
    secService.style.display = (state.dashboardSegment === 'ALL' || state.dashboardSegment === 'SERVICE') ? 'block' : 'none';
  }
}
window.setDashboardSegment = setDashboardSegment;

async function loadDashboardData() {
  try {
    // 1. Pastikan semua dataset terkait sudah tersedia
    const toFetch = [];
    if (!state.orders || state.orders.length === 0) toFetch.push(fetchResource('orders'));
    if (!state.projects || state.projects.length === 0) toFetch.push(fetchResource('projects'));
    if (!state.quotations || state.quotations.length === 0) toFetch.push(fetchResource('quotations'));
    if (!state.bom || state.bom.length === 0) toFetch.push(fetchResource('bom'));
    if (!state.delivery || state.delivery.length === 0) toFetch.push(fetchResource('delivery'));
    if (!state.service_expenses || state.service_expenses.length === 0) toFetch.push(fetchResource('service_expenses'));
    if (!state.activity_logs || state.activity_logs.length === 0) toFetch.push(fetchResource('activity_logs'));
    if (toFetch.length > 0) {
      await Promise.allSettled(toFetch);
    }

    try {
      const res = await fetch(`/api/stats?_t=${Date.now()}`, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'Pragma': 'no-cache'
        }
      });
      if (res.ok) {
        state.stats = await res.json();
      }
    } catch (e) {
      // Abaikan jika offline / direct Supabase
    }

    // 2. Kalkulasi Metrik DASHBOARD PRODUK MANUFAKTUR
    const nonDraftQuos = (state.quotations || []).filter(q => !(q.status === 'Draft' || Boolean(q.isDraft)));
    const productQuos = nonDraftQuos.filter(q => q.quotationType !== 'jasa');
    const productQuoTotalVal = productQuos.reduce((sum, q) => sum + (Number(q.grandTotal) || 0), 0);

    const productOrders = (state.orders || []).filter(o => !isServiceOrder(o));
    const productOrderTotalVal = productOrders.reduce((sum, o) => sum + (Number(o.grandTotal) || 0), 0);
    const productActiveOrdersCount = productOrders.filter(o => o.status !== 'Delivered' && o.status !== 'Cancelled').length;

    const bomCount = (state.bom || []).length;
    const bomAcceptedCount = (state.bom || []).filter(b => b.status === 'Accepted').length;

    const deliveryCount = (state.delivery || []).length;
    const deliveryActiveCount = (state.delivery || []).filter(d => d.status !== 'Delivered' && d.status !== 'Selesai').length;

    // Update Elemen KPI Produk
    const elProdQuoVal = document.getElementById('kpi-product-quotations-val');
    const elProdQuoAmt = document.getElementById('kpi-product-quotations-amount');
    if (elProdQuoVal) elProdQuoVal.textContent = `${productQuos.length} Penawaran`;
    if (elProdQuoAmt) elProdQuoAmt.textContent = formatRupiah(productQuoTotalVal);

    const elProdOrdVal = document.getElementById('kpi-product-orders-val');
    const elProdOrdAmt = document.getElementById('kpi-product-orders-amount');
    if (elProdOrdVal) elProdOrdVal.textContent = `${productOrders.length} Order`;
    if (elProdOrdAmt) elProdOrdAmt.textContent = formatRupiah(productOrderTotalVal);

    const elProdBomVal = document.getElementById('kpi-product-bom-val');
    const elProdBomSub = document.getElementById('kpi-product-bom-sub');
    if (elProdBomVal) elProdBomVal.textContent = `${bomCount} Formula`;
    if (elProdBomSub) elProdBomSub.textContent = `${bomAcceptedCount} Disetujui (Accepted)`;

    const elProdDelVal = document.getElementById('kpi-product-delivery-val');
    const elProdDelSub = document.getElementById('kpi-product-delivery-sub');
    if (elProdDelVal) elProdDelVal.textContent = `${deliveryCount} Pengiriman`;
    if (elProdDelSub) elProdDelSub.textContent = `${deliveryActiveCount} Pengiriman Aktif`;

    const elProdOrdBadge = document.getElementById('dashboard-product-orders-badge');
    if (elProdOrdBadge) elProdOrdBadge.textContent = `${productActiveOrdersCount} Order Produk Aktif`;

    const elProdOrdCountText = document.getElementById('table-product-orders-count-text');
    if (elProdOrdCountText) elProdOrdCountText.textContent = `${productOrders.length} Pesanan Produk`;

    // 3. Kalkulasi Metrik DASHBOARD LAYANAN JASA
    const serviceQuos = nonDraftQuos.filter(q => q.quotationType === 'jasa');
    const serviceQuoTotalVal = serviceQuos.reduce((sum, q) => sum + (Number(q.grandTotal) || 0), 0);

    const serviceOrders = (state.orders || []).filter(o => isServiceOrder(o));
    const serviceOrderTotalVal = serviceOrders.reduce((sum, o) => sum + (Number(o.grandTotal) || 0), 0);

    const serviceExpenses = state.service_expenses || [];
    const serviceExpenseTotalAmount = serviceExpenses.reduce((sum, e) => {
      const tot = Number(e.totalAmount) || ((Number(e.transportAmount) || 0) + (Number(e.mealAmount) || 0));
      return sum + tot;
    }, 0);

    const serviceDisbursedTotal = serviceExpenses.filter(e => e.status === 'Dicairkan').reduce((sum, e) => {
      const tot = Number(e.totalAmount) || ((Number(e.transportAmount) || 0) + (Number(e.mealAmount) || 0));
      return sum + tot;
    }, 0);

    const servicePendingCount = serviceExpenses.filter(e => e.status !== 'Dicairkan' && e.status !== 'Ditolak').length;

    // Update Elemen KPI Jasa
    const elSvcQuoVal = document.getElementById('kpi-service-quotations-val');
    const elSvcQuoAmt = document.getElementById('kpi-service-quotations-amount');
    if (elSvcQuoVal) elSvcQuoVal.textContent = `${serviceQuos.length} Penawaran`;
    if (elSvcQuoAmt) elSvcQuoAmt.textContent = formatRupiah(serviceQuoTotalVal);

    const elSvcOrdVal = document.getElementById('kpi-service-orders-val');
    const elSvcOrdAmt = document.getElementById('kpi-service-orders-amount');
    if (elSvcOrdVal) elSvcOrdVal.textContent = `${serviceOrders.length} Order Jasa`;
    if (elSvcOrdAmt) elSvcOrdAmt.textContent = formatRupiah(serviceOrderTotalVal);

    const elSvcExpTotalVal = document.getElementById('kpi-service-expenses-total-val');
    const elSvcExpCountSub = document.getElementById('kpi-service-expenses-count-sub');
    if (elSvcExpTotalVal) elSvcExpTotalVal.textContent = formatRupiah(serviceExpenseTotalAmount);
    if (elSvcExpCountSub) elSvcExpCountSub.textContent = `${serviceExpenses.length} Pengajuan Biaya`;

    const elSvcDisbursedVal = document.getElementById('kpi-service-disbursed-val');
    const elSvcPendingSub = document.getElementById('kpi-service-pending-sub');
    if (elSvcDisbursedVal) elSvcDisbursedVal.textContent = formatRupiah(serviceDisbursedTotal);
    if (elSvcPendingSub) elSvcPendingSub.textContent = `${servicePendingCount} Menunggu Pencairan`;

    const elSvcOrdCountText = document.getElementById('table-service-orders-count-text');
    if (elSvcOrdCountText) elSvcOrdCountText.textContent = `${serviceOrders.length} Pesanan Jasa`;

    // 4. Backward Compatibility untuk KPI lama jika ada
    const summary = state.stats?.summary || {};
    const kpiQuotationsVal = document.getElementById('kpi-quotations-val');
    const kpiQuotationsAmount = document.getElementById('kpi-quotations-amount');
    if (kpiQuotationsVal) kpiQuotationsVal.textContent = `${summary.totalQuotations ?? nonDraftQuos.length} Penawaran`;
    if (kpiQuotationsAmount) kpiQuotationsAmount.textContent = formatRupiah(summary.totalQuotationValue ?? (productQuoTotalVal + serviceQuoTotalVal));

    const kpiOrdersVal = document.getElementById('kpi-orders-val');
    const kpiOrdersAmount = document.getElementById('kpi-orders-amount');
    if (kpiOrdersVal) kpiOrdersVal.textContent = `${summary.totalOrders || (state.orders?.length || 0)} Order`;
    if (kpiOrdersAmount) kpiOrdersAmount.textContent = formatRupiah(summary.totalOrderValue || (productOrderTotalVal + serviceOrderTotalVal));

    // 5. Render Tables (Produk Manufaktur & Layanan Jasa)
    renderDashboardGanttChart();
    renderDashboardServiceTable();

    // 6. Render Gantt Chart Project Berjalan, Log Kegiatan & Workload
    renderDashboardProjectGantt();
    if (typeof renderDashboardLogGantt === 'function') {
      renderDashboardLogGantt();
    }
    if (typeof updateWorkloadTabVisibility === 'function') {
      updateWorkloadTabVisibility();
    }
    if (typeof renderDashboardWorkload === 'function') {
      renderDashboardWorkload();
    }

    // 7. Terapkan segmen preferensi pengguna
    const savedSegment = localStorage.getItem('ubm_dashboard_segment') || 'ALL';
    setDashboardSegment(savedSegment);

    // 8. Pertahankan tab dashboard yang sedang dipilih (default: 'project')
    let targetTab = state.dashboardActiveTab;
    if (!targetTab) {
      try { targetTab = localStorage.getItem('ubm_dashboard_active_tab'); } catch (e) {}
    }
    if (!targetTab) targetTab = 'project';
    if (targetTab === 'workload' && typeof canAccessWorkloadTab === 'function' && !canAccessWorkloadTab()) {
      targetTab = 'project';
    }
    switchDashboardTab(targetTab);

    if (window.lucide) lucide.createIcons();
  } catch (err) {
    console.error('Failed to load dashboard data:', err);
  }
}

// -------------------------------------------------------------
// DASHBOARD SEARCH FILTER HANDLERS
// -------------------------------------------------------------
function onDashboardSearchInput(val) {
  state.searchQuery = (val || '').trim();
  const globalSearch = document.getElementById('global-search');
  if (globalSearch && globalSearch.value !== val) {
    globalSearch.value = val;
  }
  const clearBtn = document.getElementById('dashboard-search-clear-btn');
  if (clearBtn) {
    clearBtn.style.display = val && val.trim().length > 0 ? 'inline-flex' : 'none';
  }
  renderDashboardGanttChart();
  renderDashboardServiceTable();
}

function clearDashboardSearch() {
  state.searchQuery = '';
  const input = document.getElementById('dashboard-search-input');
  if (input) input.value = '';
  const globalSearch = document.getElementById('global-search');
  if (globalSearch) globalSearch.value = '';
  const clearBtn = document.getElementById('dashboard-search-clear-btn');
  if (clearBtn) clearBtn.style.display = 'none';
  renderDashboardGanttChart();
  renderDashboardServiceTable();
  if (input) input.focus();
}

// -------------------------------------------------------------
// GANTT CHART & PROJECT TIMELINE MONITORING TABLE RENDERER
// (KHUSUS PRODUK MANUFAKTUR & PROJECT FABRIKASI)
// -------------------------------------------------------------
function renderDashboardGanttChart() {
  const tbody = document.getElementById('gantt-chart-table-body');
  if (!tbody) return;

  // Saring: HANYA produk manufaktur & non-jasa
  const orders = (state.orders || []).filter(o => !isServiceOrder(o));
  const projects = (state.projects || []).filter(p => !isProjectService(p));
  const todayStr = new Date().toISOString().split('T')[0];

  let totalCount = 0;
  let inProgressCount = 0;
  let completedCount = 0;
  let overdueCount = 0;
  let holdCount = 0;

  // Process all project items (both Orders and Direct Projects)
  const processedItems = [];
  const processedOrderIds = new Set();

  orders.forEach(order => {
    processedOrderIds.add(order.id);
    const project = projects.find(p => p.orderId === order.id);
    const firstItemName = order.items?.[0]?.itemName || 'Produk Pesanan';
    const milestones = (Array.isArray(project?.tasks) && project.tasks.length > 0)
      ? project.tasks
      : (Array.isArray(project?.milestones) ? project.milestones : []);
    const totalMs = milestones.length;
    const completedMs = milestones.filter(m => m.status === 'Completed').length;
    const inProgressMs = milestones.filter(m => m.status === 'In Progress').length;
    const overdueTasksCount = milestones.filter(m => m.dueDate && m.dueDate < todayStr && m.status !== 'Completed').length;
    const hasTimeline = totalMs > 0;
    const startDate = hasTimeline ? (project?.startDate || order.orderDate || '-') : '-';
    const dueDate = hasTimeline ? (project?.dueDate || order.dueDate || '') : '';

    // Calculate Progress %
    let progress = 0;
    if (hasTimeline) {
      if (typeof project?.progressPercent === 'number' && project.progressPercent > 0) {
        progress = project.progressPercent;
      } else {
        progress = Math.min(100, Math.round(((completedMs + (inProgressMs * 0.5)) / totalMs) * 100));
      }
    } else {
      progress = 0;
    }

    // Determine Schedule Health & Overdue status
    let healthKey = 'PENDING';
    let healthLabel = 'Pending (Belum Mulai)';
    let healthBadge = 'badge-secondary';
    let healthIcon = 'pause-circle';

    const isCompleted = hasTimeline && (progress >= 100 || project?.status === 'Completed' || order.status === 'Delivered');
    const isOnHold = project?.status === 'On Hold' || (project?.notes && project.notes.toLowerCase().includes('kendala'));
    const isOverdue = hasTimeline && dueDate && dueDate < todayStr && !isCompleted;
    const isStarted = hasTimeline && (inProgressMs > 0 || completedMs > 0 || project?.status === 'In Progress' || progress > 0);

    if (isCompleted) {
      healthKey = 'COMPLETED';
      healthLabel = 'Completed';
      healthBadge = 'badge-success';
      healthIcon = 'check-circle';
      completedCount++;
    } else if (isOnHold) {
      healthKey = 'ON_HOLD';
      healthLabel = 'Ada Kendala / Hold';
      healthBadge = 'badge-amber';
      healthIcon = 'alert-triangle';
      holdCount++;
      inProgressCount++;
    } else if (isOverdue) {
      healthKey = 'OVERDUE';
      healthLabel = 'Overdue / Lewat Jadwal';
      healthBadge = 'badge-danger';
      healthIcon = 'clock';
      overdueCount++;
      inProgressCount++;
    } else if (isStarted) {
      healthKey = 'IN_PROGRESS';
      healthLabel = 'On Track (Berjalan)';
      healthBadge = 'badge-purple';
      healthIcon = 'play-circle';
      inProgressCount++;
    } else {
      healthKey = 'PENDING';
      healthLabel = 'Pending (Belum Mulai)';
      healthBadge = 'badge-secondary';
      healthIcon = 'clock';
    }

    totalCount++;

    // Calculate days remaining or days late
    let diffDays = 0;
    let overdueDays = 0;
    let daysLabel = '';
    if (dueDate) {
      const diffMs = new Date(dueDate).getTime() - new Date(todayStr).getTime();
      diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
      overdueDays = diffDays < 0 ? Math.abs(diffDays) : 0;

      if (isCompleted) {
        daysLabel = `<span class="badge badge-success" style="font-size: 10px; padding: 2px 6px; font-weight: 600; display: inline-flex; align-items: center; gap: 3px;"><i data-lucide="check" style="width: 10px; height: 10px;"></i> 0 Overdue (Selesai)</span>`;
      } else if (overdueDays > 0) {
        daysLabel = `<span class="badge badge-danger" style="font-size: 10px; padding: 2px 6px; font-weight: 700; display: inline-flex; align-items: center; gap: 3px;"><i data-lucide="alert-circle" style="width: 10px; height: 10px;"></i> Overdue ${overdueDays} Hari</span>`;
      } else if (diffDays === 0) {
        daysLabel = `<span class="badge badge-amber" style="font-size: 10px; padding: 2px 6px; font-weight: 700; display: inline-flex; align-items: center; gap: 3px;"><i data-lucide="clock" style="width: 10px; height: 10px;"></i> Deadline Hari Ini</span>`;
      } else {
        daysLabel = `<span class="badge badge-info" style="font-size: 10px; padding: 2px 6px; font-weight: 600; display: inline-flex; align-items: center; gap: 3px;"><i data-lucide="clock" style="width: 10px; height: 10px;"></i> 0 Overdue (Sisa ${diffDays} hari)</span>`;
      }
    } else {
      daysLabel = '<span class="text-muted font-sm">-</span>';
    }

    const projectName = order.projectName || project?.projectName || firstItemName;

    processedItems.push({
      order,
      project,
      projectName,
      firstItemName,
      startDate,
      dueDate,
      diffDays,
      overdueDays,
      daysLabel,
      progress,
      isCompleted,
      healthKey,
      healthLabel,
      healthBadge,
      healthIcon,
      teamCount: project?.team?.length || 0,
      projectLead: project?.projectLead || 'Belum diassign',
      completedMs,
      inProgressMs,
      totalMs,
      hasTimeline,
      overdueTasksCount,
      hasInProgressMilestone: (inProgressMs > 0 || completedMs > 0),
      isDirect: false
    });
  });

  // Direct Projects (seperti Training Center yang dibuat mandiri di Project Management)
  projects.forEach(project => {
    if (project.isDirect || !project.orderId || !processedOrderIds.has(project.orderId)) {
      const mockOrder = {
        id: project.id,
        customerName: project.customerName || 'Internal UBM',
        customerPhone: '',
        orderDate: project.startDate || todayStr,
        dueDate: project.dueDate || '',
        projectName: project.projectName || 'Project Mandiri',
        status: project.status || 'In Progress',
        grandTotal: 0,
        isDirect: true
      };

      const milestones = (Array.isArray(project.tasks) && project.tasks.length > 0)
        ? project.tasks
        : (Array.isArray(project.milestones) ? project.milestones : []);
      const totalMs = milestones.length;
      const completedMs = milestones.filter(m => m.status === 'Completed').length;
      const inProgressMs = milestones.filter(m => m.status === 'In Progress').length;
      const overdueTasksCount = milestones.filter(m => m.dueDate && m.dueDate < todayStr && m.status !== 'Completed').length;
      const hasTimeline = totalMs > 0;
      const startDate = hasTimeline ? (project.startDate || '-') : '-';
      const dueDate = hasTimeline ? (project.dueDate || '') : '';

      let progress = 0;
      if (hasTimeline) {
        if (typeof project.progressPercent === 'number' && project.progressPercent > 0) {
          progress = project.progressPercent;
        } else {
          progress = Math.min(100, Math.round(((completedMs + (inProgressMs * 0.5)) / totalMs) * 100));
        }
      }

      let healthKey = 'PENDING';
      let healthLabel = 'Pending (Belum Mulai)';
      let healthBadge = 'badge-secondary';
      let healthIcon = 'pause-circle';

      const isCompleted = hasTimeline && (progress >= 100 || project.status === 'Completed');
      const isOnHold = project.status === 'On Hold' || (project.notes && project.notes.toLowerCase().includes('kendala'));
      const isOverdue = hasTimeline && dueDate && dueDate < todayStr && !isCompleted;
      const isStarted = hasTimeline && (inProgressMs > 0 || completedMs > 0 || project.status === 'In Progress' || progress > 0);

      if (isCompleted) {
        healthKey = 'COMPLETED';
        healthLabel = 'Completed';
        healthBadge = 'badge-success';
        healthIcon = 'check-circle';
        completedCount++;
      } else if (isOnHold) {
        healthKey = 'ON_HOLD';
        healthLabel = 'Ada Kendala / Hold';
        healthBadge = 'badge-amber';
        healthIcon = 'alert-triangle';
        holdCount++;
        inProgressCount++;
      } else if (isOverdue) {
        healthKey = 'OVERDUE';
        healthLabel = 'Overdue / Lewat Jadwal';
        healthBadge = 'badge-danger';
        healthIcon = 'clock';
        overdueCount++;
        inProgressCount++;
      } else if (isStarted) {
        healthKey = 'IN_PROGRESS';
        healthLabel = 'On Track (Berjalan)';
        healthBadge = 'badge-purple';
        healthIcon = 'play-circle';
        inProgressCount++;
      } else {
        healthKey = 'PENDING';
        healthLabel = 'Pending (Belum Mulai)';
        healthBadge = 'badge-secondary';
        healthIcon = 'clock';
      }

      totalCount++;

      let diffDays = 0;
      let overdueDays = 0;
      let daysLabel = '';
      if (dueDate) {
        const diffMs = new Date(dueDate).getTime() - new Date(todayStr).getTime();
        diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
        overdueDays = diffDays < 0 ? Math.abs(diffDays) : 0;

        if (isCompleted) {
          daysLabel = `<span class="badge badge-success" style="font-size: 10px; padding: 2px 6px; font-weight: 600; display: inline-flex; align-items: center; gap: 3px;"><i data-lucide="check" style="width: 10px; height: 10px;"></i> 0 Overdue (Selesai)</span>`;
        } else if (overdueDays > 0) {
          daysLabel = `<span class="badge badge-danger" style="font-size: 10px; padding: 2px 6px; font-weight: 700; display: inline-flex; align-items: center; gap: 3px;"><i data-lucide="alert-circle" style="width: 10px; height: 10px;"></i> Overdue ${overdueDays} Hari</span>`;
        } else if (diffDays === 0) {
          daysLabel = `<span class="badge badge-amber" style="font-size: 10px; padding: 2px 6px; font-weight: 700; display: inline-flex; align-items: center; gap: 3px;"><i data-lucide="clock" style="width: 10px; height: 10px;"></i> Deadline Hari Ini</span>`;
        } else {
          daysLabel = `<span class="badge badge-info" style="font-size: 10px; padding: 2px 6px; font-weight: 600; display: inline-flex; align-items: center; gap: 3px;"><i data-lucide="clock" style="width: 10px; height: 10px;"></i> 0 Overdue (Sisa ${diffDays} hari)</span>`;
        }
      } else {
        daysLabel = '<span class="text-muted font-sm">-</span>';
      }

      processedItems.push({
        order: mockOrder,
        project,
        projectName: project.projectName || 'Project Mandiri',
        firstItemName: project.projectName || 'Direct Project',
        startDate,
        dueDate,
        diffDays,
        overdueDays,
        daysLabel,
        progress,
        isCompleted,
        healthKey,
        healthLabel,
        healthBadge,
        healthIcon,
        teamCount: project.team?.length || 0,
        projectLead: project.projectLead || 'Belum diassign',
        completedMs,
        inProgressMs,
        totalMs,
        hasTimeline,
        overdueTasksCount,
        hasInProgressMilestone: (inProgressMs > 0 || completedMs > 0),
        isDirect: true
      });
    }
  });

  // Update Project Summary KPI Cards
  const overduePercent = totalCount > 0 ? Math.round((overdueCount / totalCount) * 100) : 0;
  
  const elProjInprogressVal = document.getElementById('kpi-proj-inprogress-val');
  const elProjInprogressSub = document.getElementById('kpi-proj-inprogress-sub');
  if (elProjInprogressVal) elProjInprogressVal.textContent = `${inProgressCount} Project`;
  if (elProjInprogressSub) elProjInprogressSub.textContent = inProgressCount > 0 ? `${inProgressCount} Project Sedang Berjalan` : 'Tidak Ada Project Berjalan';

  const elProjCompletedVal = document.getElementById('kpi-proj-completed-val');
  const elProjCompletedSub = document.getElementById('kpi-proj-completed-sub');
  if (elProjCompletedVal) elProjCompletedVal.textContent = `${completedCount} Project`;
  if (elProjCompletedSub) elProjCompletedSub.textContent = totalCount > 0 ? `${Math.round((completedCount / totalCount) * 100)}% dari Total Project` : 'Selesai 100%';

  const elProjOverdueVal = document.getElementById('kpi-proj-overdue-val');
  const elProjOverdueSub = document.getElementById('kpi-proj-overdue-sub');
  if (elProjOverdueVal) elProjOverdueVal.textContent = `${overduePercent}%`;
  if (elProjOverdueSub) elProjOverdueSub.textContent = `${overdueCount} dari ${totalCount} Project Lewat Deadline`;

  // Sort chronologically (ascending) so new projects appear at the bottom
  processedItems.sort((a, b) => {
    const dateA = a.order.orderDate || a.order.createdAt || '';
    const dateB = b.order.orderDate || b.order.createdAt || '';
    if (dateA !== dateB) return dateA.localeCompare(dateB);
    return (a.order.id || '').localeCompare(b.order.id || '');
  });

  // Search filter (Mendukung input global search di header maupun input di dashboard)
  const searchInput = document.getElementById('dashboard-search-input');
  const globalSearch = document.getElementById('global-search');
  const rawQuery = (state.searchQuery || searchInput?.value || globalSearch?.value || '').trim();
  const query = rawQuery.toLowerCase();
  const resultHint = document.getElementById('dashboard-search-result-hint');

  let displayItems = processedItems;
  const isSearchActive = query.length > 0;

  if (isSearchActive) {
    displayItems = processedItems.filter(item => {
      const id = (item.order.id || '').toLowerCase();
      const custName = (item.order.customerName || '').toLowerCase();
      const custPhone = (item.order.customerPhone || '').toLowerCase();
      const projName = (item.projectName || '').toLowerCase();
      const firstItem = (item.firstItemName || '').toLowerCase();
      const lead = (item.projectLead || '').toLowerCase();
      const start = (item.startDate || '').toLowerCase();
      const due = (item.dueDate || '').toLowerCase();
      const status = (item.healthLabel || '').toLowerCase();

      return id.includes(query) ||
             custName.includes(query) ||
             custPhone.includes(query) ||
             projName.includes(query) ||
             firstItem.includes(query) ||
             lead.includes(query) ||
             start.includes(query) ||
             due.includes(query) ||
             status.includes(query);
    });
  }

  // Update Result Hint Info
  if (resultHint) {
    if (isSearchActive) {
      resultHint.innerHTML = `Ditemukan <strong>${displayItems.length}</strong> dari <strong>${processedItems.length}</strong> project untuk "<em>${escapeHtml(rawQuery)}</em>"`;
    } else {
      resultHint.innerHTML = `Total <strong>${processedItems.length}</strong> project terdaftar`;
    }
  }

  if (displayItems.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="10" class="text-center text-muted" style="padding: 28px;">
          ${isSearchActive 
            ? `Tidak ada data project yang sesuai dengan pencarian "<strong>${escapeHtml(rawQuery)}</strong>".` 
            : 'Belum ada data project order penjualan.'}
        </td>
      </tr>
    `;
    if (window.lucide) lucide.createIcons();
    return;
  }

  // Render Table Rows (10 Kolom Terpisah untuk Jadwal Keseluruhan & Overdue Milestone)
  tbody.innerHTML = displayItems.map((item, idx) => {
    return `
      <tr>
        <td style="vertical-align: middle; text-align: center;">
          <span style="font-weight: 700; color: #64748b; font-size: 11.5px;">${idx + 1}</span>
        </td>
        <td style="vertical-align: middle;">
          ${item.isDirect 
            ? `<span class="mono-id font-bold" style="font-size: 11px; background: rgba(79, 70, 229, 0.1); color: #4338ca; padding: 2px 6px; border-radius: 4px;">${escapeHtml(item.order.id)}</span><div style="font-size: 9.5px; color: #6366f1; font-weight: 700; margin-top: 2px;">DIRECT PROJECT</div>`
            : `<span class="mono-id font-bold text-primary" style="font-size: 11.5px;">${escapeHtml(item.order.id)}</span>`}
        </td>
        <td style="vertical-align: middle;">
          <div class="font-bold text-main" style="font-size: 12.5px;">${escapeHtml(item.order.customerName)}</div>
          ${item.order.customerPhone ? `<div class="text-muted font-sm" style="font-size: 11px; margin-top: 1px;">📞 ${escapeHtml(item.order.customerPhone)}</div>` : (item.isDirect ? '<div class="text-muted font-sm" style="font-size: 10.5px; margin-top: 1px;">Project Mandiri / Internal</div>' : '')}
        </td>
        <td style="vertical-align: middle;">
          <div class="font-bold text-main" style="font-size: 12.5px; color: #1e40af; display: flex; align-items: center; gap: 6px;">
            <i data-lucide="folder-kanban" style="width: 14px; height: 14px; color: #4f46e5; flex-shrink: 0;"></i>
            <span>${escapeHtml(item.projectName)}</span>
          </div>
        </td>
        <td style="vertical-align: middle;">
          <div class="font-medium text-main" style="font-size: 12px;">${escapeHtml(item.projectLead)}</div>
          ${item.teamCount > 0 ? `<div class="text-muted font-sm" style="font-size: 11px;">+${item.teamCount} anggota tim</div>` : ''}
        </td>
        <td style="vertical-align: middle;">
          ${item.hasTimeline ? `
            <div style="font-size: 11.5px; color: #1e293b; font-weight: 600;">
              <span>${item.startDate} &rarr; <strong>${item.dueDate || '-'}</strong></span>
            </div>
            ${!item.isCompleted && item.dueDate ? `
              <div style="margin-top: 3px;">
                ${item.overdueDays > 0
                  ? `<span class="text-danger font-bold font-sm">Lewat ${item.overdueDays} hari!</span>`
                  : item.diffDays === 0
                    ? `<span class="text-danger font-bold font-sm">Deadline Hari Ini</span>`
                    : `<span class="text-muted font-sm">Sisa ${item.diffDays} hari</span>`
                }
              </div>
            ` : ''}
          ` : `
            <span class="badge badge-secondary" style="font-size: 10px; padding: 2px 7px; font-weight: 600;">Belum Input Timeline</span>
            <div class="text-muted" style="font-size: 9.5px; margin-top: 2px;">Input di Project Management</div>
          `}
        </td>
        <td style="vertical-align: middle; text-align: center;">
          ${!item.hasTimeline
            ? `<span class="badge badge-secondary" style="font-size: 10px; padding: 2px 7px;">-</span><div class="text-muted" style="font-size: 9.5px; margin-top: 2px;">Belum Ada Task</div>`
            : item.isCompleted
              ? `<span class="badge badge-success" style="font-size: 10px; padding: 2px 7px; display: inline-flex; align-items: center; gap: 3px;"><i data-lucide="check-check" style="width: 10px; height: 10px;"></i> 0 Overdue</span><div class="text-muted" style="font-size: 9.5px; margin-top: 2px;">Tuntas</div>`
              : item.overdueTasksCount > 0
                ? `<span class="badge badge-danger" style="font-size: 10px; padding: 2px 7px; font-weight: 700; display: inline-flex; align-items: center; gap: 3px;"><i data-lucide="alert-triangle" style="width: 10px; height: 10px;"></i> ${item.overdueTasksCount} Milestone</span><div style="font-size: 9.5px; color: #dc2626; font-weight: 600; margin-top: 2px;">Lewat Tanggal</div>`
                : `<span class="badge badge-success" style="font-size: 10px; padding: 2px 7px; display: inline-flex; align-items: center; gap: 3px;"><i data-lucide="check" style="width: 10px; height: 10px;"></i> 0 Overdue</span><div class="text-muted" style="font-size: 9.5px; margin-top: 2px;">On Schedule</div>`
          }
        </td>
        <td style="vertical-align: middle;">
          <div style="min-width: 115px;">
            <div style="display: flex; justify-content: space-between; align-items: center; font-size: 11px; margin-bottom: 3px;">
              <span class="font-bold text-primary">${item.progress}%</span>
              <span style="font-size: 10px; font-weight: 700; color: #16a34a; background: #ecfdf4; padding: 1px 5px; border-radius: 4px; border: 1px solid #bbf7d0;">✓ ${item.completedMs}/${item.totalMs}</span>
            </div>
            <div style="height: 6px; background: #e2e8f0; border-radius: 99px; overflow: hidden; margin-bottom: 2px;">
              <div style="width: ${item.progress}%; height: 100%; background: ${item.progress >= 100 ? '#16a34a' : '#4f46e5'}; border-radius: 99px;"></div>
            </div>
            <div style="font-size: 10px; color: #475569;">
              <strong class="text-success">${item.completedMs}</strong> dari <strong>${item.totalMs}</strong> task selesai
            </div>
          </div>
        </td>
        <td style="vertical-align: middle; text-align: center;">
          <span class="badge ${item.healthBadge}" style="font-size: 10px; padding: 3px 8px; display: inline-flex; align-items: center; gap: 4px;">
            <i data-lucide="${item.healthIcon}" style="width: 11px; height: 11px;"></i> ${item.healthLabel}
          </span>
        </td>
        <td style="vertical-align: middle; text-align: right;">
          ${item.hasInProgressMilestone ? `
            <button class="btn btn-sm btn-primary" title="Buka Detail Monitoring Timeline & Gantt Chart" style="background: #4f46e5; border-color: #4f46e5; padding: 5px 12px; font-size: 11.5px; display: inline-flex; align-items: center; gap: 5px; font-weight: 600; white-space: nowrap;" onclick="openGanttDetailModal('${item.project?.id || item.order.id}')">
              <i data-lucide="bar-chart-2" style="width: 13px; height: 13px;"></i> Gantt Chart
            </button>
          ` : `
            <button class="btn btn-sm" title="Gantt Chart belum dapat dibuka karena belum ada milestone yang berstatus 'In Progress'" style="background: #f1f5f9; color: #94a3b8; border: 1px solid #cbd5e1; padding: 5px 12px; font-size: 11.5px; display: inline-flex; align-items: center; gap: 5px; font-weight: 600; white-space: nowrap; cursor: not-allowed; opacity: 0.65;" onclick="showToast('⚠️ Gantt Chart belum dapat diakses karena belum ada milestone yang berstatus In Progress. Silakan update timeline project terlebih dahulu!', 'warning')">
              <i data-lucide="bar-chart-2" style="width: 13px; height: 13px;"></i> Gantt Chart
            </button>
          `}
        </td>
      </tr>
    `;
  }).join('');

  if (window.lucide) lucide.createIcons();
}



// =========================================================
// TABLE RENDERER: MONITORING SALES ORDER JASA & OPERASIONAL
// =========================================================
function renderDashboardServiceTable() {
  const tbody = document.getElementById('table-dashboard-service-body');
  if (!tbody) return;

  const serviceOrders = (state.orders || []).filter(o => isServiceOrder(o));
  const serviceExpenses = state.service_expenses || [];
  const rawQuery = (state.searchQuery || '').trim().toLowerCase();

  let filtered = serviceOrders;
  if (rawQuery) {
    filtered = serviceOrders.filter(o => {
      const id = (o.id || '').toLowerCase();
      const cust = (o.customerName || '').toLowerCase();
      const phone = (o.customerPhone || '').toLowerCase();
      const proj = (o.projectName || '').toLowerCase();
      const notes = (o.notes || '').toLowerCase();
      const items = (o.items || []).map(i => i.itemName || '').join(' ').toLowerCase();
      return id.includes(rawQuery) || cust.includes(rawQuery) || phone.includes(rawQuery) || proj.includes(rawQuery) || notes.includes(rawQuery) || items.includes(rawQuery);
    });
  }

  const countBadge = document.getElementById('table-service-orders-count-text');
  if (countBadge) {
    countBadge.textContent = `${filtered.length} Pesanan Jasa${rawQuery ? ' (Difilter)' : ''}`;
  }

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" class="text-center text-muted" style="padding: 28px;">
          ${rawQuery ? `Tidak ada pesanan jasa yang cocok dengan pencarian "<strong>${escapeHtml(rawQuery)}</strong>".` : 'Belum ada data Order Penjualan bertipe Jasa.'}
        </td>
      </tr>
    `;
    if (window.lucide) lucide.createIcons();
    return;
  }

  tbody.innerHTML = filtered.map((ord, idx) => {
    // Cari apakah ada pengajuan biaya untuk order ini
    const relatedExpenses = serviceExpenses.filter(e => 
      e.orderId === ord.id || 
      (e.customerName && ord.customerName && e.customerName.toLowerCase() === ord.customerName.toLowerCase())
    );

    const totalExpenseClaimed = relatedExpenses.reduce((sum, e) => {
      const tot = Number(e.totalAmount) || ((Number(e.transportAmount) || 0) + (Number(e.mealAmount) || 0));
      return sum + tot;
    }, 0);

    const hasDisbursed = relatedExpenses.some(e => e.status === 'Dicairkan');
    const hasPending = relatedExpenses.some(e => e.status !== 'Dicairkan' && e.status !== 'Ditolak');

    let expenseStatusBadge = `<span class="badge" style="background: #f1f5f9; color: #64748b; font-size: 10px; padding: 2px 7px;">Belum Diajukan</span>`;
    if (relatedExpenses.length > 0) {
      if (hasDisbursed && !hasPending) {
        expenseStatusBadge = `<span class="badge badge-success" style="font-size: 10px; padding: 2px 7px; display: inline-flex; align-items: center; gap: 3px;"><i data-lucide="check-check" style="width: 10px; height: 10px;"></i> Dicairkan</span>`;
      } else if (hasPending) {
        expenseStatusBadge = `<span class="badge badge-amber" style="font-size: 10px; padding: 2px 7px; display: inline-flex; align-items: center; gap: 3px;"><i data-lucide="clock" style="width: 10px; height: 10px;"></i> Menunggu Cair</span>`;
      } else {
        expenseStatusBadge = `<span class="badge badge-danger" style="font-size: 10px; padding: 2px 7px;">Ditolak</span>`;
      }
    }

    const firstItemName = ord.items?.[0]?.itemName || ord.projectName || 'Layanan Jasa & Servis';
    const technicianName = ord.projectLead || ord.pic || relatedExpenses[0]?.pic || relatedExpenses[0]?.team || 'Tim Teknisi Lapangan';

    return `
      <tr>
        <td style="vertical-align: middle; text-align: center;">
          <span style="font-weight: 700; color: #9a3412; font-size: 11.5px;">${idx + 1}</span>
        </td>
        <td style="vertical-align: middle;">
          <span class="mono-id font-bold" style="font-size: 11px; background: #ffedd5; color: #c2410c; padding: 2px 7px; border-radius: 4px; border: 1px solid #fed7aa;">
            ${escapeHtml(ord.id)}
          </span>
          <div style="font-size: 9.5px; color: #ea580c; font-weight: 700; margin-top: 2px;">ORDER JASA</div>
        </td>
        <td style="vertical-align: middle;">
          <div class="font-bold text-main" style="font-size: 12.5px;">${escapeHtml(ord.customerName || '-')}</div>
          <div style="font-size: 11.5px; color: #475569; display: flex; align-items: center; gap: 4px; margin-top: 2px;">
            <i data-lucide="wrench" style="width: 12px; height: 12px; color: #ea580c; flex-shrink: 0;"></i>
            <span>${escapeHtml(firstItemName)}</span>
          </div>
          ${ord.customerPhone ? `<div class="text-muted font-sm" style="font-size: 10.5px; margin-top: 1px;">📞 ${escapeHtml(ord.customerPhone)}</div>` : ''}
        </td>
        <td style="vertical-align: middle;">
          <div class="font-medium text-main" style="font-size: 12px; display: flex; align-items: center; gap: 4px;">
            <i data-lucide="user-check" style="width: 13px; height: 13px; color: #0284c7;"></i>
            <span>${escapeHtml(technicianName)}</span>
          </div>
          <div style="font-size: 10.5px; color: #64748b; margin-top: 2px;">
            Tanggal: ${ord.orderDate || ord.createdAt ? String(ord.orderDate || ord.createdAt).slice(0, 10) : '-'}
          </div>
        </td>
        <td style="vertical-align: middle; text-align: right;">
          <div class="font-mono font-bold" style="font-size: 12.5px; color: #0f172a;">
            ${formatRupiah(ord.grandTotal || 0)}
          </div>
          <div style="font-size: 10px; color: #64748b;">Nilai Tagihan</div>
        </td>
        <td style="vertical-align: middle; text-align: right;">
          <div class="font-mono font-bold" style="font-size: 12.5px; color: #ea580c;">
            ${formatRupiah(totalExpenseClaimed)}
          </div>
          <div style="font-size: 10px; color: #9a3412;">
            ${relatedExpenses.length > 0 ? `${relatedExpenses.length} Form Klaim Diajukan` : 'Belum Ada Klaim'}
          </div>
        </td>
        <td style="vertical-align: middle; text-align: center;">
          ${expenseStatusBadge}
        </td>
        <td style="vertical-align: middle; text-align: right;">
          <button type="button" class="btn btn-xs btn-primary" onclick="openServiceExpenseModal('${ord.id}')" style="background: #ea580c; border-color: #ea580c; padding: 4px 10px; font-size: 11px; display: inline-flex; align-items: center; gap: 4px; font-weight: 600; white-space: nowrap;">
            <i data-lucide="plus-circle" style="width: 12px; height: 12px;"></i> + Ajukan Biaya
          </button>
        </td>
      </tr>
    `;
  }).join('');

  if (window.lucide) lucide.createIcons();
}


window.renderDashboardServiceTable = renderDashboardServiceTable;

// -------------------------------------------------------------
function openGanttDetailModal(orderOrProjId) {
  const project = (state.projects || []).find(p => p.id === orderOrProjId || p.orderId === orderOrProjId);
  const order = (state.orders || []).find(o => o.id === orderOrProjId || (project && o.id === project.orderId));
  const isDirect = Boolean(project?.isDirect || (!order && project));

  if (!project && !order) return;

  // Jika merupakan order penjualan, validasi PO Pelanggan, Project Lead, dan BOM
  if (!isDirect && order) {
    const hasPO = Boolean(order.poDocument?.url || order.poFileUrl || order.poDocument?.name || order.poFileName);
    const isPOAndAccepted = hasPO && (order.status === 'Accepted' || ['Confirmed', 'In Production', 'Delivered'].includes(order.status));
    if (!isPOAndAccepted) {
      if (typeof promptPenugasanDisabled === 'function') {
        promptPenugasanDisabled(order.id);
      } else {
        showToast('⚠️ Wajib upload PO Pelanggan dan status Accepted terlebih dahulu!', 'warning');
      }
      return;
    }

    const hasProjectLead = Boolean(project?.projectLead && project.projectLead.trim() !== '' && project.projectLead !== 'Belum diassign');
    if (!hasProjectLead) {
      showToast('⚠️ Tentukan Project Leader pada menu Penugasan Tim terlebih dahulu!', 'warning');
      if (typeof openTeamAssignmentPage === 'function') {
        openTeamAssignmentPage(order.id);
      }
      return;
    }

    const hasBOM = (state.bom || []).some(b => b.orderId === order.id || (order.items || []).some(item => b.productName && item.itemName && b.productName.toLowerCase().trim() === item.itemName.toLowerCase().trim()));
    if (!hasBOM) {
      showToast('⚠️ Bill of Materials (BOM) belum diisi untuk order ini. Silakan isi dan simpan BOM terlebih dahulu sebelum membuat Project Management!', 'warning');
      if (typeof createBOMFromOrder === 'function') {
        createBOMFromOrder(order.id);
      }
      return;
    }
  }

  const milestones = project?.milestones || [];
  const inProgressMs = milestones.filter(m => m.status === 'In Progress' || m.status === 'in_progress').length;
  const completedMs = milestones.filter(m => m.status === 'Completed' || m.status === 'completed').length;
  const hasInProgressMilestone = (inProgressMs > 0 || completedMs > 0);

  if (!hasInProgressMilestone) {
    showToast('⚠️ Gantt Chart belum dapat dibuka karena belum ada milestone yang berstatus "In Progress" pada timeline project!', 'warning');
    return;
  }

  const projectName = project?.projectName || order?.projectName || order?.items?.[0]?.itemName || 'Project Pesanan';
  const customerName = project?.customerName || order?.customerName || (isDirect ? 'Internal UBM' : '-');
  const startDate = project?.startDate || order?.orderDate || '-';
  const dueDate = project?.dueDate || order?.dueDate || '-';
  const todayStr = new Date().toISOString().split('T')[0];

  // Header updates
  const orderIdTitle = document.getElementById('gantt-modal-order-id');
  if (orderIdTitle) {
    orderIdTitle.textContent = `${project?.id || order?.id} - ${customerName}`;
  }

  const subtitle = document.getElementById('gantt-modal-subtitle');
  if (subtitle) {
    subtitle.textContent = `Project: ${projectName} | Pelanggan / Entitas: ${customerName}`;
  }

  const editBtn = document.getElementById('gantt-modal-edit-btn');
  if (editBtn) {
    editBtn.onclick = () => {
      closeModal('gantt-detail-modal');
      if (isDirect && project) {
        if (typeof openProjectTimelinePage === 'function') {
          openProjectTimelinePage(project.id);
        } else {
          navigateTo('projects');
        }
      } else if (order) {
        openProjectManagementPage(order.id);
      }
    };
  }

  // Calculate Progress & Health Status
  const hasTimeline = Boolean(project && milestones && milestones.length > 0);
  const completedCount = milestones.filter(m => m.status === 'Completed').length;
  const inProgressCount = milestones.filter(m => m.status === 'In Progress').length;
  const totalCount = milestones.length;

  let progress = 0;
  if (hasTimeline) {
    if (typeof project?.progressPercent === 'number' && project.progressPercent > 0) {
      progress = project.progressPercent;
    } else {
      progress = Math.min(100, Math.round(((completedCount + (inProgressCount * 0.5)) / totalCount) * 100));
    }
  } else {
    progress = 0;
  }

  const isCompleted = hasTimeline && (progress >= 100 || project?.status === 'Completed' || (order && order.status === 'Delivered'));
  const isOnHold = project?.status === 'On Hold' || (project?.notes && project.notes.toLowerCase().includes('kendala'));
  const isOverdue = hasTimeline && dueDate !== '-' && dueDate < todayStr && !isCompleted;
  const isStarted = hasTimeline && (inProgressCount > 0 || completedCount > 0 || progress > 0);

  let healthBadge = isCompleted ? 'badge-success' :
                    isOnHold ? 'badge-amber' :
                    isOverdue ? 'badge-danger' :
                    isStarted ? 'badge-purple' : 'badge-secondary';

  let healthText = isCompleted ? 'Completed (Selesai)' :
                   isOnHold ? 'Ada Kendala / Hold' :
                   isOverdue ? 'Overdue (Lewat Jadwal)' :
                   isStarted ? 'On Track (In Progress)' : 'Pending (Belum Mulai)';

  // Metadata Strip
  const metaContainer = document.getElementById('gantt-modal-meta');
  if (metaContainer) {
    const nilaiOrderHtml = order?.grandTotal ? formatRupiah(order.grandTotal) : (isDirect ? 'Direct / Non-Sales' : '-');
    metaContainer.innerHTML = `
      <div>
        <div class="text-muted font-sm" style="font-size: 11px;">Project Lead / PIC:</div>
        <div class="font-bold text-main" style="font-size: 13px;">${project?.projectLead || 'Belum diassign'}</div>
        <div class="text-muted" style="font-size: 11px;">${project?.department || 'Engineering'}</div>
      </div>
      <div>
        <div class="text-muted font-sm" style="font-size: 11px;">Timeline Project:</div>
        <div class="font-bold text-main" style="font-size: 13px;">${startDate} &rarr; ${dueDate}</div>
        <div class="text-muted" style="font-size: 11px;">Nilai Order: <strong>${nilaiOrderHtml}</strong></div>
      </div>
      <div>
        <div class="text-muted font-sm" style="font-size: 11px;">Status Kesehatan Jadwal:</div>
        <div><span class="badge ${healthBadge}" style="font-size: 11.5px; font-weight: 700;">${healthText}</span></div>
      </div>
      <div>
        <div class="text-muted font-sm" style="font-size: 11px;">Tim Pelaksana:</div>
        <div class="font-bold text-main" style="font-size: 13px;">${project?.team?.length || 0} Orang Terdaftar</div>
      </div>
    `;
  }

  const progressText = document.getElementById('gantt-modal-progress-text');
  if (progressText) progressText.textContent = `${progress}% Selesai`;

  // Render Milestones Gantt Chart Bars
  const contentContainer = document.getElementById('gantt-modal-chart-content');
  if (contentContainer) {
    const milestones = project?.milestones || [];
    if (milestones.length === 0) {
      contentContainer.innerHTML = '<div class="text-center text-muted" style="padding: 24px; font-size: 13px;">Belum ada milestone tahapan pengerjaan yang diinput pada project ini.</div>';
    } else {
      contentContainer.innerHTML = `
        <div style="display: flex; flex-direction: column; gap: 14px;">
          ${milestones.map((ms, idx) => {
            const msStatus = ms.status || 'Pending';
            const msBadgeClass = msStatus === 'Completed' ? 'badge-success' :
                                  msStatus === 'In Progress' ? 'badge-purple' : 'badge-secondary';
            
            const msColor = msStatus === 'Completed' ? '#10b981' :
                            msStatus === 'In Progress' ? '#6366f1' : '#cbd5e1';

            const msPercent = msStatus === 'Completed' ? 100 :
                              msStatus === 'In Progress' ? 55 : 0;

            const msStart = ms.startDate || startDate || '-';
            const msEnd = ms.dueDate || dueDate || '-';

            return `
              <div style="background: #f8fafc; border: 1px solid var(--border-color); border-radius: 8px; padding: 12px 16px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; flex-wrap: wrap; gap: 8px;">
                  <div style="display: flex; align-items: center; gap: 8px;">
                    <span style="background: #e2e8f0; color: #334155; width: 22px; height: 22px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700;">${idx + 1}</span>
                    <div>
                      <div class="font-bold text-main" style="font-size: 13px;">${ms.title}</div>
                      <div class="text-muted" style="font-size: 11px;">PIC: <strong>${ms.pic || 'Belum diisi'}</strong> &bull; Jadwal: <span class="font-mono">${msStart}</span> s/d <span class="font-mono">${msEnd}</span></div>
                    </div>
                  </div>
                  <div>
                    <span class="badge ${msBadgeClass}" style="font-weight: 700; font-size: 11px;">${msStatus}</span>
                  </div>
                </div>

                <!-- Visual Horizontal Gantt Bar for this Milestone -->
                <div style="width: 100%; height: 12px; background: #e2e8f0; border-radius: 6px; overflow: hidden; position: relative;">
                  <div style="width: ${msPercent}%; height: 100%; background: ${msColor}; border-radius: 6px; transition: width 0.3s ease;"></div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }
  }

  openModal('gantt-detail-modal');
  if (window.lucide) lucide.createIcons();
}



// =========================================================
// DASHBOARD TAB NAVIGATION: PROJECT, LOG, WORKLOAD & RINGKASAN
// =========================================================
function switchDashboardTab(tabName) {
  if (tabName === 'workload' && typeof canAccessWorkloadTab === 'function' && !canAccessWorkloadTab()) {
    tabName = 'project';
  }
  state.dashboardActiveTab = tabName;
  try { localStorage.setItem('ubm_dashboard_active_tab', tabName); } catch (e) {}

  const btnRingkasan = document.getElementById('tab-btn-dashboard-ringkasan');
  const btnProject = document.getElementById('tab-btn-dashboard-project');
  const btnLog = document.getElementById('tab-btn-dashboard-log');
  const btnWorkload = document.getElementById('tab-btn-dashboard-workload');
  const contentRingkasan = document.getElementById('dashboard-tab-content-ringkasan');
  const contentProject = document.getElementById('dashboard-tab-content-project');
  const contentLog = document.getElementById('dashboard-tab-content-log');
  const contentWorkload = document.getElementById('dashboard-tab-content-workload');

  const allBtns = [btnProject, btnLog, btnWorkload, btnRingkasan];
  allBtns.forEach(btn => {
    if (!btn) return;
    btn.classList.remove('active');
    btn.style.background = 'transparent';
    btn.style.color = '#64748b';
    btn.style.boxShadow = 'none';
  });

  if (contentProject) contentProject.style.display = 'none';
  if (contentLog) contentLog.style.display = 'none';
  if (contentWorkload) contentWorkload.style.display = 'none';
  if (contentRingkasan) contentRingkasan.style.display = 'none';

  if (tabName === 'project') {
    if (btnProject) {
      btnProject.classList.add('active');
      btnProject.style.background = '#ffffff';
      btnProject.style.color = '#2563eb';
      btnProject.style.boxShadow = '0 1px 3px rgba(0,0,0,0.12)';
    }
    if (contentProject) contentProject.style.display = 'block';
    renderDashboardProjectGantt();
    setTimeout(scrollGanttToToday, 100);
  } else if (tabName === 'log') {
    if (btnLog) {
      btnLog.classList.add('active');
      btnLog.style.background = '#ffffff';
      btnLog.style.color = '#0f766e';
      btnLog.style.boxShadow = '0 1px 3px rgba(0,0,0,0.12)';
    }
    if (contentLog) contentLog.style.display = 'block';
    if (typeof renderDashboardLogGantt === 'function') {
      renderDashboardLogGantt();
    }
    setTimeout(scrollLogGanttToToday, 100);
  } else if (tabName === 'workload') {
    if (btnWorkload) {
      btnWorkload.classList.add('active');
      btnWorkload.style.background = '#ffffff';
      btnWorkload.style.color = '#6d28d9';
      btnWorkload.style.boxShadow = '0 1px 3px rgba(0,0,0,0.12)';
    }
    if (contentWorkload) contentWorkload.style.display = 'block';
    if (typeof renderDashboardWorkload === 'function') {
      renderDashboardWorkload();
    }
  } else {
    if (btnRingkasan) {
      btnRingkasan.classList.add('active');
      btnRingkasan.style.background = '#ffffff';
      btnRingkasan.style.color = '#2563eb';
      btnRingkasan.style.boxShadow = '0 1px 3px rgba(0,0,0,0.12)';
    }
    if (contentRingkasan) contentRingkasan.style.display = 'block';
    renderDashboardGanttChart();
    renderDashboardServiceTable();
    const savedSegment = localStorage.getItem('ubm_dashboard_segment') || 'ALL';
    setDashboardSegment(savedSegment);
  }
  if (window.lucide) lucide.createIcons();
}



function onProjectGanttSearch(val) {
  state.projectGanttSearch = (val || '').trim();
  renderDashboardProjectGantt();
}

function scrollGanttToToday() {
  const container = document.getElementById('gantt-main-scroll-container');
  if (!container) return;
  const todayBadge = container.querySelector('.gantt-today-badge');
  const todayLine = container.querySelector('.gantt-today-line');
  const targetEl = todayBadge || todayLine;
  if (targetEl) {
    const targetScroll = Math.max(0, targetEl.offsetLeft - (container.clientWidth / 2));
    container.scrollTo({ left: targetScroll, behavior: 'smooth' });
  }
}

// Safe collapse state initialization
window.state = window.state || {};
state.ganttCollapsedProjects = state.ganttCollapsedProjects || {};

function toggleGanttProjectCollapse(projId) {
  state.ganttCollapsedProjects = state.ganttCollapsedProjects || {};
  state.ganttCollapsedProjects[projId] = !state.ganttCollapsedProjects[projId];
  renderDashboardProjectGantt();
}

function toggleAllGanttCollapse() {
  state.ganttCollapsedProjects = state.ganttCollapsedProjects || {};
  const projects = state.projects || [];
  const anyOpen = projects.some(p => !state.ganttCollapsedProjects[p.id]);
  projects.forEach(p => {
    state.ganttCollapsedProjects[p.id] = anyOpen;
  });
  renderDashboardProjectGantt();
}

// =========================================================
// GANTT CHART FULL SCREEN CONTROLLER
// =========================================================
// GANTT CHART FULL SCREEN CONTROLLER (NATIVE POWERPOINT PRESENTATION MODE)
// =========================================================
async function toggleGanttFullScreen() {
  // Jika tab aktif adalah ringkasan, arahkan ke project; jika log aktif, tetap di log
  const targetTab = state.dashboardActiveTab === 'log' ? 'log' : 'project';
  if (typeof switchDashboardTab === 'function' && state.dashboardActiveTab !== targetTab) {
    switchDashboardTab(targetTab);
  }

  const wrapper = targetTab === 'log'
    ? (document.getElementById('dashboard-log-gantt-wrapper') || document.querySelector('.dashboard-gantt-wrapper'))
    : (document.querySelector('#dashboard-tab-content-project .dashboard-gantt-wrapper') || document.querySelector('.dashboard-gantt-wrapper') || document.getElementById('view-dashboard'));
  if (!wrapper) return;

  const isAlreadyNative = Boolean(document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement);

  if (!isAlreadyNative) {
    try {
      if (wrapper.requestFullscreen) {
        await wrapper.requestFullscreen();
      } else if (wrapper.webkitRequestFullscreen) {
        await wrapper.webkitRequestFullscreen();
      } else if (wrapper.msRequestFullscreen) {
        await wrapper.msRequestFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch (err) {
      console.warn('Native requestFullscreen could not be launched:', err);
    }
    wrapper.classList.add('gantt-fullscreen-mode');
  } else {
    try {
      if (document.exitFullscreen) {
        await document.exitFullscreen();
      } else if (document.webkitExitFullscreen) {
        await document.webkitExitFullscreen();
      } else if (document.mozCancelFullScreen) {
        await document.mozCancelFullScreen();
      } else if (document.msExitFullscreen) {
        await document.msExitFullscreen();
      }
    } catch (err) {
      console.warn('Native exitFullscreen failed:', err);
    }
    wrapper.classList.remove('gantt-fullscreen-mode');
  }

  updateGanttFullScreenUI();
}
window.toggleGanttFullScreen = toggleGanttFullScreen;

function updateGanttFullScreenUI() {
  const isLogTab = state.dashboardActiveTab === 'log';
  const wrapper = isLogTab
    ? document.getElementById('dashboard-log-gantt-wrapper')
    : document.querySelector('#dashboard-tab-content-project .dashboard-gantt-wrapper');
  const allWrappers = document.querySelectorAll('.dashboard-gantt-wrapper');
  const anyFull = Boolean(document.fullscreenElement || document.webkitFullscreenElement || Array.from(allWrappers).some(w => w.classList.contains('gantt-fullscreen-mode')));

  if (wrapper) {
    if (anyFull) {
      wrapper.classList.add('gantt-fullscreen-mode');
    } else {
      allWrappers.forEach(w => w.classList.remove('gantt-fullscreen-mode'));
    }
  } else if (!anyFull) {
    allWrappers.forEach(w => w.classList.remove('gantt-fullscreen-mode'));
  }

  // Update button icon & text di toolbar Gantt Project & Log
  const icon = document.getElementById('btn-gantt-fullscreen-icon');
  const text = document.getElementById('btn-gantt-fullscreen-text');
  if (icon) icon.setAttribute('data-lucide', anyFull ? 'minimize-2' : 'maximize');
  if (text) text.textContent = anyFull ? 'Keluar Fullscreen (ESC)' : 'Layar Penuh';

  const logIcon = document.getElementById('btn-log-gantt-fullscreen-icon');
  const logText = document.getElementById('btn-log-gantt-fullscreen-text');
  if (logIcon) logIcon.setAttribute('data-lucide', anyFull ? 'minimize-2' : 'maximize');
  if (logText) logText.textContent = anyFull ? 'Keluar Fullscreen (ESC)' : 'Layar Penuh';

  // Update button icon & text di header atas
  const topIcon = document.getElementById('btn-top-fullscreen-icon');
  const topText = document.getElementById('btn-top-fullscreen-text');
  if (topIcon) topIcon.setAttribute('data-lucide', anyFull ? 'minimize-2' : 'maximize');
  if (topText) topText.textContent = anyFull ? 'Keluar Layar Penuh' : 'Layar Penuh';

  // Prevent background scrolling when in full screen
  document.body.style.overflow = anyFull ? 'hidden' : '';

  if (window.lucide) {
    lucide.createIcons();
  }

  // Recalculate layout and Gantt width for the fullscreen width
  setTimeout(() => {
    if (state.dashboardActiveTab === 'log' && typeof renderDashboardLogGantt === 'function') {
      renderDashboardLogGantt();
    } else {
      renderDashboardProjectGantt();
    }
  }, 80);
}

// Event listener native fullscreen change (ESC key atau F11 browser)
document.addEventListener('fullscreenchange', updateGanttFullScreenUI);
document.addEventListener('webkitfullscreenchange', updateGanttFullScreenUI);
document.addEventListener('mozfullscreenchange', updateGanttFullScreenUI);
document.addEventListener('MSFullscreenChange', updateGanttFullScreenUI);

// ESC key to exit full screen fallback
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const isAlreadyNative = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    if (isAlreadyNative && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    let changed = false;
    document.querySelectorAll('.dashboard-gantt-wrapper.gantt-fullscreen-mode').forEach(w => {
      w.classList.remove('gantt-fullscreen-mode');
      changed = true;
    });
    if (changed) {
      updateGanttFullScreenUI();
    }
  }
});

// Fit Screen Toggle: Menyesuaikan Lebar Timeline agar Pas di Layar Laptop Tanpa Scroll Horizontal
function toggleGanttFitScreen() {
  state.ganttFitScreen = (state.ganttFitScreen === false) ? true : false;
  try { localStorage.setItem('ubm_gantt_fitscreen', state.ganttFitScreen); } catch (e) {}
  updateFitScreenBtnUI();
  renderDashboardProjectGantt();
}
window.toggleGanttFitScreen = toggleGanttFitScreen;

function updateFitScreenBtnUI() {
  const isFit = state.ganttFitScreen !== false; // default true
  const btn = document.getElementById('btn-gantt-fitscreen');
  const scrollContainer = document.getElementById('gantt-main-scroll-container');
  if (btn) {
    if (isFit) {
      btn.style.background = '#eff6ff';
      btn.style.color = '#1d4ed8';
      btn.style.borderColor = '#bfdbfe';
      btn.innerHTML = `<i data-lucide="shrink" style="width: 14px; height: 14px;"></i> <span>Fit Layar (No Scroll)</span>`;
    } else {
      btn.style.background = 'transparent';
      btn.style.color = '#475569';
      btn.style.borderColor = '#cbd5e1';
      btn.innerHTML = `<i data-lucide="zoom-in" style="width: 14px; height: 14px;"></i> <span>Detail Harian (Scroll)</span>`;
    }
  }
  if (scrollContainer) {
    if (isFit) {
      scrollContainer.classList.add('fit-screen');
    } else {
      scrollContainer.classList.remove('fit-screen');
    }
  }
  if (window.lucide) lucide.createIcons();
}



function openGanttMilestoneDetail(projId, msId) {
  // Jika sedang dalam mode native fullscreen, keluar dulu agar modal popup terlihat di atas layar
  const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
  if (fsEl && document.exitFullscreen) {
    document.exitFullscreen().catch(() => {});
  }
  const activeFsWrapper = document.querySelector('.dashboard-gantt-wrapper.gantt-fullscreen-mode');
  if (activeFsWrapper) {
    activeFsWrapper.classList.remove('gantt-fullscreen-mode');
    if (typeof updateGanttFullScreenUI === 'function') updateGanttFullScreenUI();
  }

  const p = (state.projects || []).find(x => x.id === projId || x.orderId === projId);
  if (p) {
    if ((!Array.isArray(p.milestones) || p.milestones.length === 0) && Array.isArray(p.tasks) && p.tasks.length > 0) {
      p.milestones = p.tasks;
    }
    currentActiveProjectData = p;
    currentActiveProjectOrderId = p.id || p.orderId;
    if (msId && typeof openMilestoneDetailModal === 'function') {
      openMilestoneDetailModal(msId);
      return;
    }
  }
  if (typeof openProjectTimelinePage === 'function') {
    openProjectTimelinePage(projId);
  }
}

// Global Gantt Tooltip Singleton
function initGanttTooltip() {
  let tip = document.getElementById('dashboard-gantt-tooltip');
  if (!tip) {
    tip = document.createElement('div');
    tip.id = 'dashboard-gantt-tooltip';
    tip.className = 'gantt-tooltip';
    tip.style.position = 'fixed';
    tip.style.display = 'none';
    tip.style.pointerEvents = 'none';
    tip.style.zIndex = '99999';
    document.body.appendChild(tip);
  }
  return tip;
}

function showGanttTooltip(e, html) {
  const tip = initGanttTooltip();
  if (!tip) return;
  tip.innerHTML = html;
  tip.style.display = 'block';
  tip.classList.add('visible');
  moveGanttTooltip(e);
}

function moveGanttTooltip(e) {
  const tip = document.getElementById('dashboard-gantt-tooltip');
  if (!tip || tip.style.display === 'none') return;
  const tipWidth = tip.offsetWidth || 280;
  const tipHeight = tip.offsetHeight || 120;
  let x = e.clientX + 14;
  let y = e.clientY + 14;
  if (x + tipWidth > window.innerWidth - 10) {
    x = Math.max(10, e.clientX - tipWidth - 14);
  }
  if (y + tipHeight > window.innerHeight - 10) {
    y = Math.max(10, e.clientY - tipHeight - 14);
  }
  tip.style.left = `${x}px`;
  tip.style.top = `${y}px`;
}

function hideGanttTooltip() {
  const tip = document.getElementById('dashboard-gantt-tooltip');
  if (tip) {
    tip.style.display = 'none';
    tip.classList.remove('visible');
    tip.innerHTML = '';
  }
}

function formatGanttDate(dateStr) {
  if (!dateStr || dateStr === '-') return '-';
  try {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const d = parseInt(parts[2], 10);
      const m = parseInt(parts[1], 10);
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
      return `${d} ${months[m - 1]} ${parts[0]}`;
    }
    return dateStr;
  } catch {
    return dateStr;
  }
}

function getPicAvatar(name) {
  if (!name || name === 'Belum diassign') return '??';
  const clean = name.replace(/^(Ir\.|Dr\.|Drs\.|Dra\.|Prof\.)\s*/i, '').trim();
  const words = clean.split(/\s+/);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return clean.substring(0, 2).toUpperCase();
}

// =========================================================
// GANTT CHART ENGINE: ALL RUNNING PROJECTS
// =========================================================
function renderDashboardProjectGantt() {
  const container = document.getElementById('dashboard-project-gantt-view');
  if (!container) return;

  // 1. Data Source Riil dari Project Management (HANYA yang sudah diinput timeline & milestones)
  const allOrders = state.orders || [];
  const allProjects = state.projects || [];
  const todayStr = new Date().toISOString().split('T')[0];

  const combinedProjects = [];

  // HANYA tampilkan project yang benar-benar sudah menginput Timeline & Milestone di Project Management
  allProjects.forEach(p => {
    const matchingOrder = p.orderId ? allOrders.find(o => o.id === p.orderId) : null;
    const isSvc = isProjectService(p) || (matchingOrder ? isServiceOrder(matchingOrder) : false);
    if (isSvc) return; // Project Management & Timeline khusus Produk / Project Non-Jasa

    const rawTasks = (Array.isArray(p.tasks) && p.tasks.length > 0)
      ? p.tasks
      : (Array.isArray(p.milestones) ? p.milestones : []);
    const msList = rawTasks.filter(m => m && m.title);
    // Jika belum menginput timeline/milestone di Project Management, JANGAN tampilkan di Gantt Chart Dashboard
    if (msList.length === 0) return;

    const orderItems = matchingOrder?.items || [];
    const firstItemName = orderItems[0]?.itemName || '';
    const projName = p.projectName || matchingOrder?.projectName || (firstItemName ? `${firstItemName}` : 'Proyek Engineering');
    const custName = p.customerName || matchingOrder?.customerName || (p.isDirect ? 'Internal Politeknik Takumi' : '-');

    const start = p.startDate || msList[0]?.startDate || matchingOrder?.orderDate || todayStr;
    const due = p.dueDate || msList[msList.length - 1]?.dueDate || matchingOrder?.dueDate || '';

    combinedProjects.push({
      id: p.id,
      orderId: p.orderId || null,
      projectName: projName,
      customerName: custName,
      projectLead: p.projectLead || 'Belum diassign',
      department: p.department || 'Engineering',
      status: p.status || (matchingOrder ? (matchingOrder.status === 'Accepted' || matchingOrder.status === 'In Production' ? 'In Progress' : matchingOrder.status) : 'In Progress'),
      startDate: start,
      dueDate: due,
      progressPercent: typeof p.progressPercent === 'number' && p.progressPercent > 0 ? p.progressPercent : Math.round((msList.filter(m => m.status === 'Completed').length / msList.length) * 100),
      milestones: msList,
      team: p.team || [],
      isDirect: Boolean(p.isDirect || !p.orderId),
      isService: false,
      order: matchingOrder
    });
  });

  // Helper Project Running
  function isProjectRunning(p) {
    if (p.status === 'Completed' || p.status === 'Cancelled') return false;
    if (p.order && (p.order.status === 'Delivered' || p.order.status === 'Cancelled')) return false;
    return true;
  }

  // Count running projects for badge and stats
  const runningProjects = combinedProjects.filter(isProjectRunning);
  const badgeTab = document.getElementById('badge-dashboard-project-count');
  if (badgeTab) badgeTab.textContent = runningProjects.length;

  const kpiRunning = document.getElementById('kpi-gantt-running-count');
  const kpiRunningSub = document.getElementById('kpi-gantt-running-sub');
  const runningSvcCount = runningProjects.filter(p => p.isService).length;
  const runningProdCount = runningProjects.filter(p => !p.isService && !p.isInternal).length;
  const runningIntCount = runningProjects.filter(p => p.isInternal).length;

  if (kpiRunning) kpiRunning.textContent = `${runningProjects.length} Project`;
  if (kpiRunningSub) {
    const parts = [];
    if (runningProdCount > 0) parts.push(`${runningProdCount} Produk`);
    if (runningSvcCount > 0) parts.push(`${runningSvcCount} Jasa`);
    if (runningIntCount > 0) parts.push(`${runningIntCount} Mandiri`);
    kpiRunningSub.textContent = parts.length > 0 ? `${parts.join(' • ')} Aktif` : 'Tidak Ada Project Berjalan';
  }

  // Calculate task-level stats across running projects
  let totalTasks = 0;
  let activeTasks = 0;
  let completedTasks = 0;
  let overdueTasks = 0;

  runningProjects.forEach(p => {
    const msList = p.milestones || [];
    totalTasks += msList.length;
    msList.forEach(m => {
      const isComp = m.status === 'Completed';
      const isOver = !isComp && m.dueDate && m.dueDate < todayStr;
      if (isComp) completedTasks++;
      else if (m.status === 'In Progress') activeTasks++;
      if (isOver) overdueTasks++;
    });
  });

  const kpiTotalTasks = document.getElementById('kpi-gantt-total-tasks');
  const kpiActiveTasks = document.getElementById('kpi-gantt-active-tasks');
  if (kpiTotalTasks) kpiTotalTasks.textContent = `${totalTasks} Task`;
  if (kpiActiveTasks) kpiActiveTasks.textContent = `${activeTasks} Sedang Dikerjakan`;

  const kpiCompTasks = document.getElementById('kpi-gantt-completed-tasks');
  const kpiCompPercent = document.getElementById('kpi-gantt-completed-percent');
  const compPercentVal = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
  if (kpiCompTasks) kpiCompTasks.textContent = `${completedTasks} Task`;
  if (kpiCompPercent) kpiCompPercent.textContent = `${compPercentVal}% Selesai`;

  const kpiOverdueTasks = document.getElementById('kpi-gantt-overdue-tasks');
  const kpiOverdueSub = document.getElementById('kpi-gantt-overdue-sub');
  if (kpiOverdueTasks) kpiOverdueTasks.textContent = `${overdueTasks} Task`;
  if (kpiOverdueSub) kpiOverdueSub.textContent = overdueTasks > 0 ? `${overdueTasks} Task Melewati Deadline!` : 'Semua Task On Schedule';

  // 2. Apply Filters (Status Filter, Type Filter & Search Filter)
  const filterSelect = document.getElementById('gantt-status-filter');
  const filterMode = filterSelect?.value || 'ALL';
  const typeFilterSelect = document.getElementById('gantt-type-filter');
  const typeFilter = typeFilterSelect?.value || 'ALL';

  let displayProjects = combinedProjects;

  // Filter Type: ALL, PRODUCT, SERVICE, INTERNAL
  if (typeFilter === 'PRODUCT') {
    displayProjects = displayProjects.filter(p => !p.isService && !p.isInternal);
  } else if (typeFilter === 'SERVICE') {
    displayProjects = displayProjects.filter(p => p.isService);
  } else if (typeFilter === 'INTERNAL') {
    displayProjects = displayProjects.filter(p => p.isInternal);
  }

  // Filter Status
  if (filterMode === 'RUNNING') {
    displayProjects = displayProjects.filter(isProjectRunning);
  } else if (filterMode === 'OVERDUE') {
    displayProjects = displayProjects.filter(p => {
      const isOver = p.dueDate && p.dueDate < todayStr && p.status !== 'Completed';
      const hasOverTask = (p.milestones || []).some(m => m.dueDate && m.dueDate < todayStr && m.status !== 'Completed');
      return isOver || hasOverTask;
    });
  } else if (filterMode === 'ON_TRACK') {
    displayProjects = displayProjects.filter(p => {
      const isOver = p.dueDate && p.dueDate < todayStr;
      const hasOverTask = (p.milestones || []).some(m => m.dueDate && m.dueDate < todayStr && m.status !== 'Completed');
      return isProjectRunning(p) && !isOver && !hasOverTask;
    });
  }

  // Search input filter
  const searchQuery = (state.projectGanttSearch || '').toLowerCase().trim();
  if (searchQuery) {
    displayProjects = displayProjects.filter(p => {
      const name = (p.projectName || '').toLowerCase();
      const cust = (p.customerName || '').toLowerCase();
      const lead = (p.projectLead || '').toLowerCase();
      const id = (p.id || '').toLowerCase();
      const orderId = (p.orderId || '').toLowerCase();
      const msMatch = (p.milestones || []).some(m => {
        return (m.title || '').toLowerCase().includes(searchQuery) || (m.pic || '').toLowerCase().includes(searchQuery);
      });
      return name.includes(searchQuery) || cust.includes(searchQuery) || lead.includes(searchQuery) || id.includes(searchQuery) || orderId.includes(searchQuery) || msMatch;
    });
  }

  // Empty state handling
  if (displayProjects.length === 0) {
    container.innerHTML = `
      <div style="padding: 48px 24px; text-align: center; color: #64748b;">
        <i data-lucide="folder-kanban" style="width: 48px; height: 48px; color: #94a3b8; margin-bottom: 12px; stroke-width: 1.5;"></i>
        <h4 style="font-size: 15px; font-weight: 700; color: #1e293b; margin: 0 0 6px 0;">${searchQuery ? 'Tidak Ada Project Ditemukan' : 'Belum Ada Timeline Project yang Diinput'}</h4>
        <p style="font-size: 12.5px; color: #64748b; margin: 0 0 16px 0; max-width: 480px; margin-left: auto; margin-right: auto;">
          ${searchQuery
            ? `Tidak ada project atau task yang cocok dengan kata kunci "<strong>${escapeHtml(searchQuery)}</strong>".`
            : 'Project (seperti Smart Door) baru akan tampil pada Gantt Chart setelah Timeline & Task Project diinput pada menu <strong>Project Management</strong> atau <strong>Order Penjualan</strong>.'}
        </p>
        <button type="button" class="btn btn-primary" onclick="navigateTo('projects')" style="display: inline-flex; align-items: center; gap: 6px;">
          <i data-lucide="folder-kanban"></i> Buka Project Management
        </button>
      </div>
    `;
    if (window.lucide) lucide.createIcons();
    return;
  }

  // 3. Compute dynamic date bounds for weekly timeline (Format MINGGU bukan hari)
  const todayDate = new Date(todayStr);
  todayDate.setHours(0, 0, 0, 0);

  const activeDates = [todayDate];
  displayProjects.forEach(p => {
    if (p.startDate && p.startDate !== '-') activeDates.push(new Date(p.startDate));
    if (p.dueDate && p.dueDate !== '-') activeDates.push(new Date(p.dueDate));
    (p.milestones || []).forEach(m => {
      if (m.startDate && m.startDate !== '-') activeDates.push(new Date(m.startDate));
      if (m.dueDate && m.dueDate !== '-') activeDates.push(new Date(m.dueDate));
    });
  });

  const minTimeRaw = Math.min(...activeDates.map(d => d.getTime()));
  const maxTimeRaw = Math.max(...activeDates.map(d => d.getTime()));

  // Helper untuk mendapatkan awal minggu (Senin) & akhir minggu (Minggu)
  function getMondayOfWeek(d) {
    const dt = new Date(d);
    const day = dt.getDay();
    const diff = dt.getDate() - day + (day === 0 ? -6 : 1);
    dt.setDate(diff);
    dt.setHours(0, 0, 0, 0);
    return dt;
  }

  function getSundayOfWeek(d) {
    const mon = getMondayOfWeek(d);
    const sun = new Date(mon);
    sun.setDate(sun.getDate() + 6);
    sun.setHours(23, 59, 59, 999);
    return sun;
  }

  // Batasi rentang awal maksimal 2 minggu sebelum hari ini agar timeline tidak melar ke masa lalu
  const maxPastLimit = new Date(todayDate);
  maxPastLimit.setDate(maxPastLimit.getDate() - 14);

  const effectiveMinTime = Math.max(minTimeRaw, maxPastLimit.getTime());
  const startMonday = getMondayOfWeek(effectiveMinTime);

  // Pastikan rentang akhir minimal 4 minggu ke depan dari hari ini
  const minFutureLimit = new Date(todayDate);
  minFutureLimit.setDate(minFutureLimit.getDate() + 28);
  const effectiveMaxTime = Math.max(maxTimeRaw, minFutureLimit.getTime());
  const endSunday = getSundayOfWeek(effectiveMaxTime);

  // Generate Array Minggu (Weeks)
  const weeks = [];
  const monthNamesShort = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const monthNamesIndo = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

  let iterMon = new Date(startMonday);
  let weekIndex = 1;

  while (iterMon <= endSunday) {
    const iterSun = new Date(iterMon);
    iterSun.setDate(iterSun.getDate() + 6);
    iterSun.setHours(23, 59, 59, 999);

    const sDay = iterMon.getDate();
    const eDay = iterSun.getDate();
    const sMonth = monthNamesShort[iterMon.getMonth()];
    const eMonth = monthNamesShort[iterSun.getMonth()];

    // Label rentang minggu sangat ringkas: misal "20-26 Okt" atau "27 Okt-2 Nov"
    const rangeLabel = (sMonth === eMonth) ? `${sDay}-${eDay} ${sMonth}` : `${sDay} ${sMonth}-${eDay} ${eMonth}`;
    const isCurrentWeek = (todayDate >= iterMon && todayDate <= iterSun);

    weeks.push({
      index: weekIndex++,
      startDate: new Date(iterMon),
      endDate: new Date(iterSun),
      startTime: iterMon.getTime(),
      endTime: iterSun.getTime(),
      label: `M${weekIndex - 1}`,
      rangeLabel,
      monthName: monthNamesIndo[iterMon.getMonth()],
      monthIdx: iterMon.getMonth(),
      year: iterMon.getFullYear(),
      isCurrentWeek
    });

    iterMon.setDate(iterMon.getDate() + 7);
  }

  // Grouping Minggu berdasarkan Bulan untuk Header Baris 1
  const monthGroups = [];
  let currentGroup = null;
  weeks.forEach(w => {
    const label = `${w.monthName.toUpperCase()} ${w.year}`;
    if (!currentGroup || currentGroup.label !== label) {
      if (currentGroup) monthGroups.push(currentGroup);
      currentGroup = { label, weekCount: 1 };
    } else {
      currentGroup.weekCount++;
    }
  });
  if (currentGroup) monthGroups.push(currentGroup);

  // Hitung Lebar Layout Timeline (Fit Screen & Compact)
  const scrollContainer = document.querySelector('.gantt-scroll-container');
  const isFitScreen = state.ganttFitScreen !== false;
  if (scrollContainer) {
    if (isFitScreen) scrollContainer.classList.add('fit-screen');
    else scrollContainer.classList.remove('fit-screen');
  }

  const stickyWidth = 515; // 220 + 110 + 100 + 85 = 515px
  const containerClientWidth = scrollContainer ? (scrollContainer.clientWidth || window.innerWidth - 280) : 1100;
  const availableTimelineWidth = Math.max(450, containerClientWidth - stickyWidth - 4);

  const weekWidth = isFitScreen 
    ? Math.max(75, Math.floor(availableTimelineWidth / weeks.length)) 
    : 85;
  const totalTimelineWidth = weeks.length * weekWidth;

  const timelineStartTime = weeks[0].startTime;
  const timelineEndTime = weeks[weeks.length - 1].endTime;
  const totalTimelineMs = timelineEndTime - timelineStartTime;

  // Posisi Garis Hari Ini (Merah)
  const todayTime = todayDate.getTime();
  const todayLeftPx = (todayTime >= timelineStartTime && todayTime <= timelineEndTime)
    ? Math.round(((todayTime - timelineStartTime) / totalTimelineMs) * totalTimelineWidth)
    : -100;

  // Helper kalkulasi posisi bar proyek / task
  function calculateBarMetrics(startStr, endStr) {
    const sStr = startStr && startStr !== '-' ? startStr : todayStr;
    const eStr = endStr && endStr !== '-' ? endStr : sStr;

    const sDate = new Date(sStr);
    sDate.setHours(0, 0, 0, 0);
    const eDate = new Date(eStr);
    eDate.setHours(23, 59, 59, 999);

    const sTime = sDate.getTime();
    const eTime = Math.max(sTime, eDate.getTime());

    const clampedSTime = Math.max(timelineStartTime, Math.min(timelineEndTime, sTime));
    const clampedETime = Math.max(timelineStartTime, Math.min(timelineEndTime, eTime));

    const leftPx = Math.round(((clampedSTime - timelineStartTime) / totalTimelineMs) * totalTimelineWidth);
    const rightPx = Math.round(((clampedETime - timelineStartTime) / totalTimelineMs) * totalTimelineWidth);
    const widthPx = Math.max(18, rightPx - leftPx);

    const durationDays = Math.max(1, Math.round((eTime - sTime) / (1000 * 60 * 60 * 24)) + 1);

    return { leftPx, widthPx, durationDays };
  }

  // 4. Render Table Header dengan Skala Mingguan
  const headerHtml = `
    <thead>
      <tr style="height: 48px;">
        <th class="gantt-col-task" style="position: sticky; left: 0; z-index: 20; background: #f8fafc; width: 220px; min-width: 220px; max-width: 220px; box-shadow: 2px 0 4px -2px rgba(0,0,0,0.06); padding: 6px 8px;">
          <div style="display: flex; align-items: center; gap: 5px;">
            <i data-lucide="layers" style="width: 13px; height: 13px; color: #4f46e5;"></i>
            <span style="font-weight: 700; font-size: 11px; color: #334155;">PROYEK & TAHAPAN</span>
          </div>
        </th>
        <th class="gantt-col-pic" style="position: sticky; left: 220px; z-index: 20; background: #f8fafc; width: 110px; min-width: 110px; max-width: 110px; box-shadow: 2px 0 4px -2px rgba(0,0,0,0.06); padding: 6px 8px;">
          <div style="display: flex; align-items: center; gap: 5px;">
            <i data-lucide="user-check" style="width: 13px; height: 13px; color: #0284c7;"></i>
            <span style="font-weight: 700; font-size: 11px; color: #334155;">PIC / LEAD</span>
          </div>
        </th>
        <th class="gantt-col-schedule" style="position: sticky; left: 330px; z-index: 20; background: #f8fafc; width: 100px; min-width: 100px; max-width: 100px; box-shadow: 2px 0 4px -2px rgba(0,0,0,0.06); padding: 6px 8px;">
          <div style="display: flex; align-items: center; gap: 5px;">
            <i data-lucide="calendar" style="width: 13px; height: 13px; color: #16a34a;"></i>
            <span style="font-weight: 700; font-size: 11px; color: #334155;">JADWAL</span>
          </div>
        </th>
        <th class="gantt-col-status" style="position: sticky; left: 430px; z-index: 20; background: #f8fafc; width: 85px; min-width: 85px; max-width: 85px; box-shadow: 3px 0 6px -2px rgba(0,0,0,0.12); border-right: 2px solid #cbd5e1; padding: 6px 8px;">
          <div style="display: flex; align-items: center; gap: 5px;">
            <i data-lucide="activity" style="width: 13px; height: 13px; color: #d97706;"></i>
            <span style="font-weight: 700; font-size: 11px; color: #334155;">STATUS</span>
          </div>
        </th>
        <th class="gantt-col-timeline" style="width: ${totalTimelineWidth}px; min-width: ${totalTimelineWidth}px; padding: 0;">
          <div class="gantt-timeline-header-container" style="width: ${totalTimelineWidth}px;">
            <!-- Bulan Row -->
            <div class="gantt-month-row" style="height: 22px;">
              ${monthGroups.map(mg => `
                <div class="gantt-month-cell" style="width: ${mg.weekCount * weekWidth}px; font-weight: 700; font-size: 10.5px; color: #334155; border-right: 1px solid #cbd5e1; line-height: 22px;">
                  ${mg.label}
                </div>
              `).join('')}
            </div>
            <!-- Minggu Row (Weekly Scale) -->
            <div class="gantt-weeks-row" style="position: relative; height: 26px;">
              ${weeks.map(w => `
                <div class="gantt-week-cell ${w.isCurrentWeek ? 'current-week' : ''}" style="width: ${weekWidth}px;">
                  <span style="font-size: 8px; font-weight: 700; text-transform: uppercase;">${w.label}</span>
                  <span style="font-weight: 600; font-size: 9px;">${w.rangeLabel}</span>
                </div>
              `).join('')}
              ${todayLeftPx >= 0 ? `
                <div class="gantt-today-badge" style="left: ${todayLeftPx}px;">HARI INI</div>
              ` : ''}
            </div>
          </div>
        </th>
      </tr>
    </thead>
  `;

  // Registry Tooltip Terpusat (Bebas Quoting Bug)
  window._ganttTooltips = {};

  // 5. Render Table Body (Projects and Nested Milestones)
  let rowsHtml = '';

  displayProjects.forEach(proj => {
    const isCollapsed = Boolean(state.ganttCollapsedProjects && state.ganttCollapsedProjects[proj.id]);
    const milestones = proj.milestones || [];
    const totalMs = milestones.length;
    const completedMs = milestones.filter(m => m.status === 'Completed').length;
    const inProgressMs = milestones.filter(m => m.status === 'In Progress').length;
    const overdueMs = milestones.filter(m => m.dueDate && m.dueDate < todayStr && m.status !== 'Completed').length;

    // Calculate project progress
    let projProgress = proj.progressPercent;
    if (typeof projProgress !== 'number') {
      if (proj.status === 'Completed') projProgress = 100;
      else if (totalMs > 0) projProgress = Math.round((completedMs / totalMs) * 100);
      else projProgress = 0;
    }

    // Determine status badge
    let statusBadgeClass = 'badge-secondary';
    let statusLabel = proj.status || 'Planning';

    if (projProgress >= 100 || proj.status === 'Completed') {
      statusBadgeClass = 'badge-success';
      statusLabel = 'Done';
    } else if (overdueMs > 0 || (proj.dueDate && proj.dueDate < todayStr && proj.status !== 'Completed')) {
      statusBadgeClass = 'badge-danger';
      statusLabel = 'Overdue';
    } else if (inProgressMs > 0 || proj.status === 'In Progress') {
      statusBadgeClass = proj.isService ? 'badge-warning' : (proj.isInternal ? 'badge-info' : 'badge-purple');
      statusLabel = 'Progress';
    }

    const projMetrics = calculateBarMetrics(proj.startDate, proj.dueDate);
    const codeBadge = proj.orderId ? escapeHtml(proj.orderId) : (proj.isDirect ? (proj.isInternal ? 'INTERNAL' : 'DIRECT') : escapeHtml(proj.id));
    const codeClass = proj.isService ? 'text-amber-700' : (proj.isInternal ? 'text-teal-700' : 'text-primary');
    const barClass = proj.isService ? 'service-summary' : (proj.isInternal ? 'internal-summary' : 'project-summary');

    // Label kategori
    let typeTag = '';
    if (proj.isService) {
      typeTag = '<span class="badge" style="font-size: 8px; padding: 1px 3px; background: #ffedd5; color: #c2410c; border: 1px solid #fed7aa; font-weight: 700; flex-shrink: 0;">🛠️ JASA</span>';
    } else if (proj.isInternal) {
      typeTag = '<span class="badge" style="font-size: 8px; padding: 1px 3px; background: #ccfbf1; color: #0f766e; border: 1px solid #99f6e4; font-weight: 700; flex-shrink: 0;">🏢 MANDIRI</span>';
    } else {
      typeTag = '<span class="badge" style="font-size: 8px; padding: 1px 3px; background: #e0e7ff; color: #4338ca; border: 1px solid #c7d2fe; font-weight: 700; flex-shrink: 0;">📦 PRODUK</span>';
    }

    // Aksi tombol & klik yang aman tanpa error toast
    let actionBtnHtml = '';
    let barOnClickAttr = '';

    if (proj.isService) {
      actionBtnHtml = `
        <button type="button" class="btn btn-xs btn-outline" onclick="if (typeof openServiceExpenseModal === 'function') openServiceExpenseModal('${proj.orderId || proj.id}');" title="Pengajuan Biaya Operasional Jasa" style="font-size: 8px; padding: 1px 4px; color: #ea580c; border-color: #fed7aa; background: #fff7ed; flex-shrink: 0; white-space: nowrap;">
          <i data-lucide="car" style="width: 10px; height: 10px;"></i> Biaya Ops
        </button>
      `;
      barOnClickAttr = `if (typeof openServiceExpenseModal === 'function') openServiceExpenseModal('${proj.orderId || proj.id}');`;
    } else if (proj.isInternal) {
      actionBtnHtml = `
        <button type="button" class="btn btn-xs btn-outline" onclick="navigateTo('logs')" title="Lihat Aktivitas Log UBM" style="font-size: 8px; padding: 1px 4px; color: #0d9488; border-color: #99f6e4; background: #f0fdfa; flex-shrink: 0; white-space: nowrap;">
          <i data-lucide="list" style="width: 10px; height: 10px;"></i> Log
        </button>
      `;
      barOnClickAttr = `navigateTo('logs');`;
    } else {
      actionBtnHtml = `
        <button type="button" class="btn btn-xs btn-outline" onclick="openProjectTimelinePage('${proj.orderId || proj.id}')" title="Detail Timeline Gantt" style="font-size: 8px; padding: 1px 4px; flex-shrink: 0; white-space: nowrap;">
          <i data-lucide="external-link" style="width: 10px; height: 10px;"></i> Timeline
        </button>
      `;
      barOnClickAttr = `openProjectTimelinePage('${proj.orderId || proj.id}');`;
    }

    // Registrasi Tooltip Project ke Registry
    const projTipKey = `tip_proj_${proj.id}`;
    window._ganttTooltips[projTipKey] = `
      <div style="font-weight: 700; color: ${proj.isService ? '#fdba74' : (proj.isInternal ? '#5eead4' : '#a5b4fc')}; font-size: 11px; margin-bottom: 2px;">
        ${proj.isService ? '🛠️ PROYEK JASA' : (proj.isInternal ? '🏢 PROYEK MANDIRI UBM' : '📦 PROYEK MANUFAKTUR')}
      </div>
      <div style="font-weight: 700; font-size: 12.5px; margin-bottom: 5px;">${escapeHtml(proj.projectName)}</div>
      <div style="font-size: 11px; color: #cbd5e1; margin-bottom: 2px;">🏢 Klien: <strong style="color: #fff;">${escapeHtml(proj.customerName)}</strong></div>
      <div style="font-size: 11px; color: #cbd5e1; margin-bottom: 2px;">👤 PIC: <strong style="color: #fff;">${escapeHtml(proj.projectLead)}</strong> (${escapeHtml(proj.department)})</div>
      <div style="font-size: 11px; color: #cbd5e1; margin-bottom: 2px;">📅 Jadwal: <strong style="color: #fff;">${formatGanttDate(proj.startDate)} &rarr; ${formatGanttDate(proj.dueDate)}</strong> (${projMetrics.durationDays} hari)</div>
      <div style="font-size: 11px; color: #cbd5e1; margin-bottom: 2px;">📊 Progress: <strong style="color: #4ade80;">${projProgress}%</strong> (${completedMs}/${totalMs} Task Selesai)</div>
      <div style="font-size: 11px; color: #cbd5e1;">⚡ Status: <strong style="color: #facc15;">${statusLabel}</strong></div>
    `;

    // A. Project Parent Row (Compact: height 32px)
    rowsHtml += `
      <tr class="gantt-project-header-row ${proj.isService ? 'is-service-project' : ''}" style="height: 32px;">
        <!-- Col 1: Project Info (Width: 220px, Left: 0) -->
        <td class="gantt-col-task" style="position: sticky; left: 0; z-index: 10; background: #f8fafc; width: 220px; min-width: 220px; max-width: 220px; box-shadow: 2px 0 4px -2px rgba(0,0,0,0.06); padding: 4px 6px;">
          <div style="display: flex; align-items: center; gap: 4px; overflow: hidden;">
            <button type="button" class="btn-ghost btn-xs" onclick="toggleGanttProjectCollapse('${proj.id}')" title="${isCollapsed ? 'Buka Task' : 'Tutup Task'}" style="padding: 1px; display: inline-flex; align-items: center; justify-content: center; color: #475569; flex-shrink: 0;">
              <i data-lucide="${isCollapsed ? 'chevron-right' : 'chevron-down'}" style="width: 13px; height: 13px;"></i>
            </button>
            <div style="min-width: 0; flex: 1; overflow: hidden;">
              <div class="font-bold text-main" style="font-size: 11px; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.2;" title="${escapeAttr(proj.projectName)}">
                ${escapeHtml(proj.projectName)}
              </div>
              <div style="display: flex; align-items: center; gap: 4px; margin-top: 1px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;">
                ${typeTag}
                <span class="mono-id font-bold ${codeClass}" style="font-size: 8.5px; background: rgba(0,0,0,0.04); padding: 0 3px; border-radius: 3px;">${codeBadge}</span>
                <span style="font-size: 9px; color: #64748b; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(proj.customerName)}</span>
              </div>
            </div>
            ${actionBtnHtml}
          </div>
        </td>

        <!-- Col 2: PIC Lead (Width: 110px, Left: 220px) -->
        <td class="gantt-col-pic" style="position: sticky; left: 220px; z-index: 10; background: #f8fafc; width: 110px; min-width: 110px; max-width: 110px; box-shadow: 2px 0 4px -2px rgba(0,0,0,0.06); padding: 4px 6px;">
          <div style="display: flex; align-items: center; gap: 5px; overflow: hidden;">
            <div style="width: 18px; height: 18px; border-radius: 50%; background: ${proj.isService ? '#ea580c' : (proj.isInternal ? '#0f766e' : '#4f46e5')}; color: #ffffff; display: flex; align-items: center; justify-content: center; font-size: 8.5px; font-weight: 700; flex-shrink: 0;">
              ${getPicAvatar(proj.projectLead)}
            </div>
            <div style="min-width: 0; overflow: hidden;">
              <div class="font-bold text-main" style="font-size: 10px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeAttr(proj.projectLead)}">${escapeHtml(proj.projectLead)}</div>
            </div>
          </div>
        </td>

        <!-- Col 3: Schedule (Width: 100px, Left: 330px) -->
        <td class="gantt-col-schedule" style="position: sticky; left: 330px; z-index: 10; background: #f8fafc; width: 100px; min-width: 100px; max-width: 100px; box-shadow: 2px 0 4px -2px rgba(0,0,0,0.06); padding: 4px 6px;">
          <div style="font-size: 9.5px; font-weight: 700; color: #1e293b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
            ${formatGanttDate(proj.startDate)} &rarr; ${formatGanttDate(proj.dueDate)}
          </div>
          <div style="margin-top: 1px;">
            <span class="badge badge-secondary" style="font-size: 8px; padding: 0 4px; font-weight: 600;">
              ${projMetrics.durationDays}h
            </span>
          </div>
        </td>

        <!-- Col 4: Status & Progress (Width: 85px, Left: 430px) -->
        <td class="gantt-col-status" style="position: sticky; left: 430px; z-index: 10; background: #f8fafc; width: 85px; min-width: 85px; max-width: 85px; box-shadow: 3px 0 6px -2px rgba(0,0,0,0.12); border-right: 2px solid #cbd5e1; padding: 4px 6px;">
          <div style="display: flex; justify-content: space-between; align-items: center; font-size: 9px; margin-bottom: 2px;">
            <span class="badge ${statusBadgeClass}" style="font-size: 8px; padding: 1px 3px;">
              ${statusLabel}
            </span>
            <span class="font-bold font-mono" style="font-size: 8.5px; color: #1e293b;">${projProgress}%</span>
          </div>
          <div style="height: 3px; background: #e2e8f0; border-radius: 99px; overflow: hidden;">
            <div style="width: ${projProgress}%; height: 100%; background: ${projProgress >= 100 ? '#10b981' : (proj.isService ? '#ea580c' : (proj.isInternal ? '#0f766e' : '#4f46e5'))};"></div>
          </div>
        </td>

        <!-- Col 5: Gantt Bar Track Canvas -->
        <td class="gantt-col-timeline" style="width: ${totalTimelineWidth}px; padding: 0;">
          <div class="gantt-track-canvas" style="width: ${totalTimelineWidth}px; height: 32px;">
            <!-- Grid lines per week -->
            ${weeks.map((w, wIdx) => `
              <div class="gantt-grid-line ${w.isCurrentWeek ? 'current-week-grid' : ''}" style="left: ${wIdx * weekWidth}px; width: ${weekWidth}px;"></div>
            `).join('')}

            <!-- Today marker line -->
            ${todayLeftPx >= 0 ? `<div class="gantt-today-line" style="left: ${todayLeftPx}px;"></div>` : ''}

            <!-- Project Summary Bar -->
            <div class="gantt-bar-item ${barClass}" 
                 style="left: ${projMetrics.leftPx}px; width: ${projMetrics.widthPx}px; height: 18px; border-radius: 4px;"
                 data-gantt-tip="${projTipKey}"
                 onclick="${barOnClickAttr}">
              <div class="gantt-bar-progress-fill" style="width: ${projProgress}%;"></div>
              <span class="gantt-bar-text" style="font-size: 9px; padding: 0 4px;">
                <i data-lucide="${proj.isService ? 'wrench' : (proj.isInternal ? 'briefcase' : 'folder')}" style="width: 10px; height: 10px; flex-shrink: 0;"></i>
                ${projMetrics.widthPx >= 45 ? `<strong>${escapeHtml(proj.projectName)}</strong> (${projProgress}%)` : ''}
              </span>
            </div>
          </div>
        </td>
      </tr>
    `;

    // B. Project Tasks / Milestones Rows (when expanded - Compact: height 24px)
    if (!isCollapsed) {
      if (milestones.length === 0) {
        rowsHtml += `
          <tr class="gantt-task-row" style="height: 24px;">
            <td class="gantt-col-task" style="position: sticky; left: 0; z-index: 5; background: #ffffff; width: 220px; min-width: 220px; max-width: 220px; padding-left: 20px; box-shadow: 2px 0 4px -2px rgba(0,0,0,0.06); padding-top: 2px; padding-bottom: 2px;">
              <div style="font-size: 10px; color: #94a3b8; font-style: italic;">
                Belum ada rincian tugas.
              </div>
            </td>
            <td class="gantt-col-pic" style="position: sticky; left: 220px; z-index: 5; background: #ffffff; width: 110px; min-width: 110px; max-width: 110px; box-shadow: 2px 0 4px -2px rgba(0,0,0,0.06);">
              <span class="text-muted" style="font-size: 9px;">-</span>
            </td>
            <td class="gantt-col-schedule" style="position: sticky; left: 330px; z-index: 5; background: #ffffff; width: 100px; min-width: 100px; max-width: 100px; box-shadow: 2px 0 4px -2px rgba(0,0,0,0.06);">
              <span class="text-muted" style="font-size: 9px;">-</span>
            </td>
            <td class="gantt-col-status" style="position: sticky; left: 430px; z-index: 5; background: #ffffff; width: 85px; min-width: 85px; max-width: 85px; box-shadow: 3px 0 6px -2px rgba(0,0,0,0.12); border-right: 2px solid #cbd5e1;">
              <span class="text-muted" style="font-size: 9px;">-</span>
            </td>
            <td class="gantt-col-timeline" style="width: ${totalTimelineWidth}px; padding: 0;">
              <div class="gantt-track-canvas" style="width: ${totalTimelineWidth}px; height: 24px;">
                ${weeks.map((w, wIdx) => `
                  <div class="gantt-grid-line ${w.isCurrentWeek ? 'current-week-grid' : ''}" style="left: ${wIdx * weekWidth}px; width: ${weekWidth}px;"></div>
                `).join('')}
                ${todayLeftPx >= 0 ? `<div class="gantt-today-line" style="left: ${todayLeftPx}px;"></div>` : ''}
              </div>
            </td>
          </tr>
        `;
      } else {
        milestones.forEach((ms, mIdx) => {
          const isComp = ms.status === 'Completed';
          const isOver = !isComp && ms.dueDate && ms.dueDate < todayStr;
          const isInProg = ms.status === 'In Progress';

          let msClass = proj.isService ? 'service-bar' : (proj.isInternal ? 'internal-bar' : 'status-pending');
          let msBadgeClass = 'badge-secondary';
          let msStatusText = ms.status || 'Pending';

          if (isComp) {
            msClass = 'status-completed';
            msBadgeClass = 'badge-success';
            msStatusText = 'Done';
          } else if (isOver) {
            msClass = 'status-overdue';
            msBadgeClass = 'badge-danger';
            msStatusText = 'Overdue';
          } else if (isInProg) {
            msClass = proj.isService ? 'service-bar' : (proj.isInternal ? 'internal-bar' : 'status-in-progress');
            msBadgeClass = proj.isService ? 'badge-warning' : (proj.isInternal ? 'badge-info' : 'badge-purple');
            msStatusText = 'Progress';
          }

          const msMetrics = calculateBarMetrics(ms.startDate || proj.startDate, ms.dueDate || proj.dueDate);
          const msPic = ms.pic || proj.projectLead || '-';
          const msHasReport = Boolean(ms.report && (ms.report.description || ms.report.reportUrl || (Array.isArray(ms.report.images) && ms.report.images.length > 0)));

          // Registrasi Tooltip Milestone ke Registry
          const msTipKey = `tip_ms_${proj.id}_${ms.id || mIdx}`;
          window._ganttTooltips[msTipKey] = `
            <div style="font-weight: 700; color: ${proj.isService ? '#fdba74' : (proj.isInternal ? '#5eead4' : '#93c5fd')}; font-size: 11px; margin-bottom: 2px;">
              ${proj.isService ? '🛠️ TAHAPAN JASA' : 'TASK'} ${mIdx + 1} &bull; ${escapeHtml(proj.projectName)}
            </div>
            <div style="font-weight: 700; font-size: 12px; margin-bottom: 4px;">${escapeHtml(ms.title)}</div>
            <div style="font-size: 10.5px; color: #cbd5e1; margin-bottom: 2px;">👤 PIC: <strong style="color: #fff;">${escapeHtml(msPic)}</strong></div>
            <div style="font-size: 10.5px; color: #cbd5e1; margin-bottom: 2px;">📅 Jadwal: <strong style="color: #fff;">${formatGanttDate(ms.startDate || proj.startDate)} &rarr; ${formatGanttDate(ms.dueDate || proj.dueDate)}</strong> (${msMetrics.durationDays} hari)</div>
            <div style="font-size: 10.5px; color: #cbd5e1; margin-bottom: 2px;">⚡ Status: <strong style="color: #facc15;">${msStatusText}</strong></div>
            <div style="font-size: 10.5px; color: ${msHasReport ? '#4ade80' : '#94a3b8'};">📄 Laporan: <strong>${msHasReport ? 'Sudah Ada Laporan' : 'Belum Ada Laporan (Klik bar untuk input)'}</strong></div>
            ${ms.notes ? `<div style="font-size: 10px; color: #94a3b8; margin-top: 3px; border-top: 1px dashed #334155; padding-top: 3px;">📝 ${escapeHtml(ms.notes)}</div>` : ''}
          `;

          const isLast = (mIdx === milestones.length - 1);
          const branchChar = isLast ? '└──' : '├──';

          rowsHtml += `
            <tr class="gantt-task-row" style="height: 24px;">
              <!-- Col 1: Task Title (Width: 220px, Left: 0) -->
              <td class="gantt-col-task" style="position: sticky; left: 0; z-index: 5; background: #ffffff; width: 220px; min-width: 220px; max-width: 220px; padding-left: 14px; box-shadow: 2px 0 4px -2px rgba(0,0,0,0.06); padding-top: 2px; padding-bottom: 2px;">
                <div style="display: flex; align-items: center; gap: 4px; overflow: hidden; cursor: pointer;" onclick="openGanttMilestoneDetail('${escapeAttr(proj.id)}', '${escapeAttr(ms.id || '')}')" title="Klik untuk melihat detail & input laporan task">
                  <span style="color: #94a3b8; font-family: monospace; font-size: 10px; user-select: none; flex-shrink: 0;">${branchChar}</span>
                  <div class="font-medium text-main" style="font-size: 10px; color: #1e293b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: 1;">
                    ${escapeHtml(ms.title)}
                  </div>
                </div>
              </td>

              <!-- Col 2: Task PIC (Width: 110px, Left: 220px) -->
              <td class="gantt-col-pic" style="position: sticky; left: 220px; z-index: 5; background: #ffffff; width: 110px; min-width: 110px; max-width: 110px; box-shadow: 2px 0 4px -2px rgba(0,0,0,0.06); padding: 2px 6px;">
                <div style="display: flex; align-items: center; gap: 4px; overflow: hidden;">
                  <div style="width: 16px; height: 16px; border-radius: 50%; background: ${proj.isService ? '#f97316' : (proj.isInternal ? '#14b8a6' : '#0284c7')}; color: #ffffff; display: flex; align-items: center; justify-content: center; font-size: 8px; font-weight: 700; flex-shrink: 0;">
                    ${getPicAvatar(msPic)}
                  </div>
                  <div class="font-medium text-main" style="font-size: 9.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeAttr(msPic)}">
                    ${escapeHtml(msPic)}
                  </div>
                </div>
              </td>

              <!-- Col 3: Task Schedule (Width: 100px, Left: 330px) -->
              <td class="gantt-col-schedule" style="position: sticky; left: 330px; z-index: 5; background: #ffffff; width: 100px; min-width: 100px; max-width: 100px; box-shadow: 2px 0 4px -2px rgba(0,0,0,0.06); padding: 2px 6px;">
                <div style="font-size: 9px; color: #334155; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                  ${formatGanttDate(ms.startDate || proj.startDate)} &rarr; ${formatGanttDate(ms.dueDate || proj.dueDate)}
                </div>
              </td>

              <!-- Col 4: Task Status (Width: 85px, Left: 430px) -->
              <td class="gantt-col-status" style="position: sticky; left: 430px; z-index: 5; background: #ffffff; width: 85px; min-width: 85px; max-width: 85px; box-shadow: 3px 0 6px -2px rgba(0,0,0,0.12); border-right: 2px solid #cbd5e1; padding: 2px 6px;">
                <span class="badge ${msBadgeClass}" style="font-size: 8px; padding: 0 4px;">
                  ${msStatusText}
                </span>
              </td>

              <!-- Col 5: Milestone Gantt Bar Track Canvas -->
              <td class="gantt-col-timeline" style="width: ${totalTimelineWidth}px; padding: 0;">
                <div class="gantt-track-canvas" style="width: ${totalTimelineWidth}px; height: 24px;">
                  <!-- Grid lines per week -->
                  ${weeks.map((w, wIdx) => `
                    <div class="gantt-grid-line ${w.isCurrentWeek ? 'current-week-grid' : ''}" style="left: ${wIdx * weekWidth}px; width: ${weekWidth}px;"></div>
                  `).join('')}

                  <!-- Today line -->
                  ${todayLeftPx >= 0 ? `<div class="gantt-today-line" style="left: ${todayLeftPx}px;"></div>` : ''}

                  <!-- Milestone Bar -->
                  <div class="gantt-bar-item ${msClass}" 
                       style="left: ${msMetrics.leftPx}px; width: ${msMetrics.widthPx}px; height: 14px; border-radius: 3px; cursor: pointer;"
                       data-gantt-tip="${msTipKey}"
                       onclick="openGanttMilestoneDetail('${escapeAttr(proj.id)}', '${escapeAttr(ms.id || '')}')">
                    <span class="gantt-bar-text" style="font-size: 8.5px; padding: 0 3px;">
                      ${msHasReport ? '📄 ' : ''}${isComp ? '✓' : isInProg ? '⚡' : isOver ? '⚠' : ''}
                      ${msMetrics.widthPx >= 35 ? `<strong>${escapeHtml(ms.title)}</strong>` : ''}
                    </span>
                  </div>
                </div>
              </td>
            </tr>
          `;
        });
      }
    }
  });

  // Assemble full table
  container.innerHTML = `
    <table class="gantt-table">
      ${headerHtml}
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>
  `;

  // Delegasi Event Tooltip Terpusat (Bebas dari bug kutip string atribut HTML)
  container.onmouseover = function(e) {
    const bar = e.target.closest('[data-gantt-tip]');
    if (bar) {
      const key = bar.getAttribute('data-gantt-tip');
      if (window._ganttTooltips && window._ganttTooltips[key]) {
        showGanttTooltip(e, window._ganttTooltips[key]);
      }
    }
  };
  container.onmousemove = function(e) {
    if (e.target.closest('[data-gantt-tip]')) {
      moveGanttTooltip(e);
    }
  };
  container.onmouseout = function(e) {
    if (e.target.closest('[data-gantt-tip]')) {
      hideGanttTooltip();
    }
  };

  if (window.lucide) lucide.createIcons();
}

// =========================================================
// GANTT CHART ENGINE: LOG KEGIATAN & KALENDER UBM
// =========================================================
state.logGanttCollapsedGroups = state.logGanttCollapsedGroups || {};

function onLogGanttSearch(val) {
  state.logGanttSearch = (val || '').trim();
  renderDashboardLogGantt();
}
window.onLogGanttSearch = onLogGanttSearch;

function scrollLogGanttToToday() {
  const container = document.getElementById('log-gantt-main-scroll-container');
  if (!container) return;
  const todayBadge = container.querySelector('.gantt-today-badge');
  const todayLine = container.querySelector('.gantt-today-line');
  const targetEl = todayBadge || todayLine;
  if (targetEl) {
    const targetScroll = Math.max(0, targetEl.offsetLeft - (container.clientWidth / 2));
    container.scrollTo({ left: targetScroll, behavior: 'smooth' });
  }
}
window.scrollLogGanttToToday = scrollLogGanttToToday;

function toggleLogGanttGroupCollapse(groupKey) {
  state.logGanttCollapsedGroups = state.logGanttCollapsedGroups || {};
  state.logGanttCollapsedGroups[groupKey] = !state.logGanttCollapsedGroups[groupKey];
  renderDashboardLogGantt();
}
window.toggleLogGanttGroupCollapse = toggleLogGanttGroupCollapse;

function toggleLogGanttFitScreen() {
  state.logGanttFitScreen = (state.logGanttFitScreen === false) ? true : false;
  try { localStorage.setItem('ubm_log_gantt_fitscreen', state.logGanttFitScreen); } catch (e) {}
  updateLogGanttFitScreenBtnUI();
  renderDashboardLogGantt();
}
window.toggleLogGanttFitScreen = toggleLogGanttFitScreen;

function updateLogGanttFitScreenBtnUI() {
  const isFit = state.logGanttFitScreen !== false;
  const btn = document.getElementById('btn-log-gantt-fitscreen');
  const scrollContainer = document.getElementById('log-gantt-main-scroll-container');
  if (btn) {
    if (isFit) {
      btn.style.background = '#eff6ff';
      btn.style.color = '#1d4ed8';
      btn.style.borderColor = '#bfdbfe';
      btn.innerHTML = `<i data-lucide="shrink" style="width: 14px; height: 14px;"></i> <span>Fit Layar (No Scroll)</span>`;
    } else {
      btn.style.background = 'transparent';
      btn.style.color = '#475569';
      btn.style.borderColor = '#cbd5e1';
      btn.innerHTML = `<i data-lucide="zoom-in" style="width: 14px; height: 14px;"></i> <span>Detail Harian (Scroll)</span>`;
    }
  }
  if (scrollContainer) {
    if (isFit) scrollContainer.classList.add('fit-screen');
    else scrollContainer.classList.remove('fit-screen');
  }
  if (window.lucide) lucide.createIcons();
}

function openDashboardLogDetail(logId) {
  // Jika sedang dalam mode native fullscreen, keluar dulu agar modal popup terlihat di atas layar
  const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
  if (fsEl && document.exitFullscreen) {
    document.exitFullscreen().catch(() => {});
  }
  const activeFsWrapper = document.querySelector('.dashboard-gantt-wrapper.gantt-fullscreen-mode');
  if (activeFsWrapper) {
    activeFsWrapper.classList.remove('gantt-fullscreen-mode');
    if (typeof updateGanttFullScreenUI === 'function') updateGanttFullScreenUI();
  }

  if (typeof openLogDetailModal === 'function') {
    openLogDetailModal(logId);
    return;
  }
  if (typeof navigateTo === 'function') {
    navigateTo('logs');
  }
}
window.openDashboardLogDetail = openDashboardLogDetail;

function renderDashboardLogGantt() {
  const container = document.getElementById('dashboard-log-gantt-view');
  const allLogs = Array.isArray(state.activity_logs) ? state.activity_logs : [];
  const todayStr = new Date().toISOString().split('T')[0];

  // Normalize log entries & status
  const normalizedLogs = allLogs.map(l => {
    const start = l.startDate || l.startTime || todayStr;
    const end = l.endDate || l.endTime || start;
    const rawStatus = l.status || 'Sedang Berjalan';
    const isCompleted = rawStatus === 'Selesai' || rawStatus === 'Completed';
    const isScheduled = rawStatus === 'Terjadwal' || rawStatus === 'Scheduled';
    const isOverdue = !isCompleted && (rawStatus === 'Overdue' || (end && end < todayStr));

    return {
      ...l,
      startDate: start,
      endDate: end,
      projectName: (l.projectName || '').trim() || 'Kegiatan Operasional UBM',
      category: (l.category || '').trim() || 'Operasional',
      task: (l.task || '').trim() || 'Kegiatan UBM',
      pic: (l.pic || '').trim() || 'Tim UBM',
      status: rawStatus,
      isCompleted,
      isScheduled,
      isOverdue
    };
  });

  // Update tab badge & KPI summary cards
  const activeCount = normalizedLogs.filter(l => !l.isCompleted && !l.isScheduled).length;
  const scheduledCount = normalizedLogs.filter(l => l.isScheduled && !l.isOverdue).length;
  const completedCount = normalizedLogs.filter(l => l.isCompleted).length;
  const overdueCount = normalizedLogs.filter(l => l.isOverdue).length;
  const runningBadgeCount = normalizedLogs.filter(l => !l.isCompleted).length;

  const badgeTab = document.getElementById('badge-dashboard-log-count');
  if (badgeTab) badgeTab.textContent = runningBadgeCount;

  // Update Card: Kegiatan Hari Ini (sesuai PIC/akun, Admin melihat semuanya)
  if (typeof updateTodayLogActivitiesCard === 'function') {
    updateTodayLogActivitiesCard(normalizedLogs);
  }

  const kpiTotal = document.getElementById('kpi-log-gantt-total-count');
  const kpiTotalSub = document.getElementById('kpi-log-gantt-total-sub');
  if (kpiTotal) kpiTotal.textContent = `${normalizedLogs.length} Log`;
  if (kpiTotalSub) {
    const groupSet = new Set(normalizedLogs.map(l => l.projectName));
    kpiTotalSub.textContent = normalizedLogs.length > 0 ? `${groupSet.size} Kelompok / Project` : 'Belum Ada Log Kegiatan';
  }

  const kpiActive = document.getElementById('kpi-log-gantt-active-count');
  const kpiActiveSub = document.getElementById('kpi-log-gantt-active-sub');
  if (kpiActive) kpiActive.textContent = `${activeCount} Log`;
  if (kpiActiveSub) kpiActiveSub.textContent = `${scheduledCount} Terjadwal`;

  const kpiComp = document.getElementById('kpi-log-gantt-completed-count');
  const kpiCompPct = document.getElementById('kpi-log-gantt-completed-percent');
  const compPct = normalizedLogs.length > 0 ? Math.round((completedCount / normalizedLogs.length) * 100) : 0;
  if (kpiComp) kpiComp.textContent = `${completedCount} Log`;
  if (kpiCompPct) kpiCompPct.textContent = `${compPct}% Selesai`;

  const kpiOver = document.getElementById('kpi-log-gantt-overdue-count');
  const kpiOverSub = document.getElementById('kpi-log-gantt-overdue-sub');
  if (kpiOver) kpiOver.textContent = `${overdueCount} Log`;
  if (kpiOverSub) kpiOverSub.textContent = overdueCount > 0 ? `${overdueCount} Log Melewati Tenggat!` : 'Semua Log On Schedule';

  if (!container) return;

  // Apply Filters
  const catFilter = document.getElementById('log-gantt-category-filter')?.value || 'ALL';
  const statusFilter = document.getElementById('log-gantt-status-filter')?.value || 'ALL';
  const searchQuery = (state.logGanttSearch || '').toLowerCase().trim();

  let displayLogs = normalizedLogs;
  if (catFilter !== 'ALL') {
    displayLogs = displayLogs.filter(l => l.category === catFilter);
  }
  if (statusFilter === 'RUNNING') {
    displayLogs = displayLogs.filter(l => !l.isCompleted);
  } else if (statusFilter === 'COMPLETED') {
    displayLogs = displayLogs.filter(l => l.isCompleted);
  } else if (statusFilter === 'OVERDUE') {
    displayLogs = displayLogs.filter(l => l.isOverdue);
  }

  if (searchQuery) {
    displayLogs = displayLogs.filter(l =>
      l.task.toLowerCase().includes(searchQuery) ||
      l.projectName.toLowerCase().includes(searchQuery) ||
      l.pic.toLowerCase().includes(searchQuery) ||
      l.category.toLowerCase().includes(searchQuery) ||
      (l.notes || '').toLowerCase().includes(searchQuery)
    );
  }

  if (displayLogs.length === 0) {
    container.innerHTML = `
      <div style="padding: 48px 24px; text-align: center; color: #64748b;">
        <i data-lucide="clipboard-list" style="width: 48px; height: 48px; color: #94a3b8; margin-bottom: 12px; stroke-width: 1.5;"></i>
        <h4 style="font-size: 15px; font-weight: 700; color: #1e293b; margin: 0 0 6px 0;">${searchQuery || catFilter !== 'ALL' || statusFilter !== 'ALL' ? 'Tidak Ada Log Kegiatan Ditemukan' : 'Belum Ada Data Log Kegiatan'}</h4>
        <p style="font-size: 12.5px; color: #64748b; margin: 0 0 16px 0; max-width: 480px; margin-left: auto; margin-right: auto;">
          ${searchQuery || catFilter !== 'ALL' || statusFilter !== 'ALL'
            ? 'Tidak ada log kegiatan yang cocok dengan filter atau kata kunci pencarian.'
            : 'Timeline Gantt Chart ini otomatis menampilkan data dari menu <strong>Log Kegiatan & Kalender UBM</strong>.'}
        </p>
        <button type="button" class="btn btn-primary" onclick="navigateTo('logs')" style="display: inline-flex; align-items: center; gap: 6px; background: #0d9488; border-color: #0d9488;">
          <i data-lucide="plus-circle"></i> Input Log Kegiatan
        </button>
      </div>
    `;
    if (window.lucide) lucide.createIcons();
    return;
  }

  // Group logs by projectName (parent row = Project / Group, child rows = Log entries)
  const groupMap = new Map();
  displayLogs.forEach(l => {
    const key = l.projectName;
    if (!groupMap.has(key)) {
      groupMap.set(key, {
        groupKey: key,
        groupTitle: key,
        logs: []
      });
    }
    groupMap.get(key).logs.push(l);
  });

  const groups = Array.from(groupMap.values()).map(g => {
    g.logs.sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));
    const starts = g.logs.map(x => x.startDate).filter(Boolean).sort();
    const ends = g.logs.map(x => x.endDate).filter(Boolean).sort();
    g.startDate = starts[0] || todayStr;
    g.endDate = ends[ends.length - 1] || g.startDate;
    const comp = g.logs.filter(x => x.isCompleted).length;
    g.progressPercent = g.logs.length > 0 ? Math.round((comp / g.logs.length) * 100) : 0;
    g.completedCount = comp;
    g.overdueCount = g.logs.filter(x => x.isOverdue).length;
    const pics = Array.from(new Set(g.logs.map(x => x.pic).filter(Boolean)));
    g.picSummary = pics.length <= 1 ? (pics[0] || 'Tim UBM') : `${pics[0]} +${pics.length - 1}`;
    return g;
  });

  // Weekly Timeline Bounds
  const todayDate = new Date(todayStr);
  todayDate.setHours(0, 0, 0, 0);

  const activeDates = [todayDate];
  displayLogs.forEach(l => {
    if (l.startDate) activeDates.push(new Date(l.startDate));
    if (l.endDate) activeDates.push(new Date(l.endDate));
  });

  const minTimeRaw = Math.min(...activeDates.map(d => d.getTime()));
  const maxTimeRaw = Math.max(...activeDates.map(d => d.getTime()));

  function getLogMondayOfWeek(d) {
    const dt = new Date(d);
    const day = dt.getDay();
    const diff = dt.getDate() - day + (day === 0 ? -6 : 1);
    dt.setDate(diff);
    dt.setHours(0, 0, 0, 0);
    return dt;
  }

  function getLogSundayOfWeek(d) {
    const mon = getLogMondayOfWeek(d);
    const sun = new Date(mon);
    sun.setDate(sun.getDate() + 6);
    sun.setHours(23, 59, 59, 999);
    return sun;
  }

  const maxPastLimit = new Date(todayDate);
  maxPastLimit.setDate(maxPastLimit.getDate() - 14);
  const effectiveMinTime = Math.max(minTimeRaw, maxPastLimit.getTime());
  const startMonday = getLogMondayOfWeek(effectiveMinTime);

  const minFutureLimit = new Date(todayDate);
  minFutureLimit.setDate(minFutureLimit.getDate() + 28);
  const effectiveMaxTime = Math.max(maxTimeRaw, minFutureLimit.getTime());
  const endSunday = getLogSundayOfWeek(effectiveMaxTime);

  const weeks = [];
  const monthNamesShort = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const monthNamesIndo = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

  let iterMon = new Date(startMonday);
  let weekIndex = 1;
  while (iterMon <= endSunday) {
    const iterSun = new Date(iterMon);
    iterSun.setDate(iterSun.getDate() + 6);
    iterSun.setHours(23, 59, 59, 999);

    const sDay = iterMon.getDate();
    const eDay = iterSun.getDate();
    const sMonth = monthNamesShort[iterMon.getMonth()];
    const eMonth = monthNamesShort[iterSun.getMonth()];
    const rangeLabel = (sMonth === eMonth) ? `${sDay}-${eDay} ${sMonth}` : `${sDay} ${sMonth}-${eDay} ${eMonth}`;
    const isCurrentWeek = (todayDate >= iterMon && todayDate <= iterSun);

    weeks.push({
      index: weekIndex++,
      startDate: new Date(iterMon),
      endDate: new Date(iterSun),
      startTime: iterMon.getTime(),
      endTime: iterSun.getTime(),
      label: `M${weekIndex - 1}`,
      rangeLabel,
      monthName: monthNamesIndo[iterMon.getMonth()],
      year: iterMon.getFullYear(),
      isCurrentWeek
    });

    iterMon.setDate(iterMon.getDate() + 7);
  }

  const monthGroups = [];
  let currentMonthGroup = null;
  weeks.forEach(w => {
    const label = `${w.monthName.toUpperCase()} ${w.year}`;
    if (!currentMonthGroup || currentMonthGroup.label !== label) {
      if (currentMonthGroup) monthGroups.push(currentMonthGroup);
      currentMonthGroup = { label, weekCount: 1 };
    } else {
      currentMonthGroup.weekCount++;
    }
  });
  if (currentMonthGroup) monthGroups.push(currentMonthGroup);

  const scrollContainer = document.getElementById('log-gantt-main-scroll-container');
  const isFitScreen = state.logGanttFitScreen !== false;
  if (scrollContainer) {
    if (isFitScreen) scrollContainer.classList.add('fit-screen');
    else scrollContainer.classList.remove('fit-screen');
  }

  const stickyWidth = 515;
  const containerClientWidth = scrollContainer ? (scrollContainer.clientWidth || window.innerWidth - 280) : 1100;
  const availableTimelineWidth = Math.max(450, containerClientWidth - stickyWidth - 4);
  const weekWidth = isFitScreen
    ? Math.max(75, Math.floor(availableTimelineWidth / weeks.length))
    : 85;
  const totalTimelineWidth = weeks.length * weekWidth;

  const timelineStartTime = weeks[0].startTime;
  const timelineEndTime = weeks[weeks.length - 1].endTime;
  const totalTimelineMs = timelineEndTime - timelineStartTime;

  const todayTime = todayDate.getTime();
  const todayLeftPx = (todayTime >= timelineStartTime && todayTime <= timelineEndTime)
    ? Math.round(((todayTime - timelineStartTime) / totalTimelineMs) * totalTimelineWidth)
    : -100;

  function calcLogBarMetrics(startStr, endStr) {
    const sStr = startStr && startStr !== '-' ? startStr : todayStr;
    const eStr = endStr && endStr !== '-' ? endStr : sStr;
    const sDate = new Date(sStr);
    sDate.setHours(0, 0, 0, 0);
    const eDate = new Date(eStr);
    eDate.setHours(23, 59, 59, 999);

    const sTime = sDate.getTime();
    const eTime = Math.max(sTime, eDate.getTime());
    const clampedSTime = Math.max(timelineStartTime, Math.min(timelineEndTime, sTime));
    const clampedETime = Math.max(timelineStartTime, Math.min(timelineEndTime, eTime));

    const leftPx = Math.round(((clampedSTime - timelineStartTime) / totalTimelineMs) * totalTimelineWidth);
    const rightPx = Math.round(((clampedETime - timelineStartTime) / totalTimelineMs) * totalTimelineWidth);
    const widthPx = Math.max(18, rightPx - leftPx);
    const durationDays = Math.max(1, Math.round((eTime - sTime) / (1000 * 60 * 60 * 24)) + 1);
    return { leftPx, widthPx, durationDays };
  }

  const headerHtml = `
    <thead>
      <tr style="height: 48px;">
        <th class="gantt-col-task" style="position: sticky; left: 0; z-index: 20; background: #f8fafc; width: 220px; min-width: 220px; max-width: 220px; box-shadow: 2px 0 4px -2px rgba(0,0,0,0.06); padding: 6px 8px;">
          <div style="display: flex; align-items: center; gap: 5px;">
            <i data-lucide="clipboard-list" style="width: 13px; height: 13px; color: #0f766e;"></i>
            <span style="font-weight: 700; font-size: 11px; color: #334155;">PROJECT & KEGIATAN LOG</span>
          </div>
        </th>
        <th class="gantt-col-pic" style="position: sticky; left: 220px; z-index: 20; background: #f8fafc; width: 110px; min-width: 110px; max-width: 110px; box-shadow: 2px 0 4px -2px rgba(0,0,0,0.06); padding: 6px 8px;">
          <div style="display: flex; align-items: center; gap: 5px;">
            <i data-lucide="user-check" style="width: 13px; height: 13px; color: #0284c7;"></i>
            <span style="font-weight: 700; font-size: 11px; color: #334155;">PIC</span>
          </div>
        </th>
        <th class="gantt-col-schedule" style="position: sticky; left: 330px; z-index: 20; background: #f8fafc; width: 100px; min-width: 100px; max-width: 100px; box-shadow: 2px 0 4px -2px rgba(0,0,0,0.06); padding: 6px 8px;">
          <div style="display: flex; align-items: center; gap: 5px;">
            <i data-lucide="calendar" style="width: 13px; height: 13px; color: #16a34a;"></i>
            <span style="font-weight: 700; font-size: 11px; color: #334155;">JADWAL</span>
          </div>
        </th>
        <th class="gantt-col-status" style="position: sticky; left: 430px; z-index: 20; background: #f8fafc; width: 85px; min-width: 85px; max-width: 85px; box-shadow: 3px 0 6px -2px rgba(0,0,0,0.12); border-right: 2px solid #cbd5e1; padding: 6px 8px;">
          <div style="display: flex; align-items: center; gap: 5px;">
            <i data-lucide="activity" style="width: 13px; height: 13px; color: #d97706;"></i>
            <span style="font-weight: 700; font-size: 11px; color: #334155;">STATUS</span>
          </div>
        </th>
        <th class="gantt-col-timeline" style="width: ${totalTimelineWidth}px; min-width: ${totalTimelineWidth}px; padding: 0;">
          <div class="gantt-timeline-header-container" style="width: ${totalTimelineWidth}px;">
            <div class="gantt-month-row" style="height: 22px;">
              ${monthGroups.map(mg => `
                <div class="gantt-month-cell" style="width: ${mg.weekCount * weekWidth}px; font-weight: 700; font-size: 10.5px; color: #334155; border-right: 1px solid #cbd5e1; line-height: 22px;">
                  ${mg.label}
                </div>
              `).join('')}
            </div>
            <div class="gantt-weeks-row" style="position: relative; height: 26px;">
              ${weeks.map(w => `
                <div class="gantt-week-cell ${w.isCurrentWeek ? 'current-week' : ''}" style="width: ${weekWidth}px;">
                  <span style="font-size: 8px; font-weight: 700; text-transform: uppercase;">${w.label}</span>
                  <span style="font-weight: 600; font-size: 9px;">${w.rangeLabel}</span>
                </div>
              `).join('')}
              ${todayLeftPx >= 0 ? `
                <div class="gantt-today-badge" style="left: ${todayLeftPx}px;">HARI INI</div>
              ` : ''}
            </div>
          </div>
        </th>
      </tr>
    </thead>
  `;

  window._ganttTooltips = window._ganttTooltips || {};
  let rowsHtml = '';

  groups.forEach((grp, gIdx) => {
    const safeGroupKey = `grp_${gIdx}_${grp.groupKey.replace(/[^a-zA-Z0-9]/g, '_')}`;
    const isCollapsed = Boolean(state.logGanttCollapsedGroups && state.logGanttCollapsedGroups[grp.groupKey]);
    const grpMetrics = calcLogBarMetrics(grp.startDate, grp.endDate);

    let grpStatusClass = 'badge-info';
    let grpStatusLabel = 'Progress';
    if (grp.progressPercent >= 100) {
      grpStatusClass = 'badge-success';
      grpStatusLabel = 'Done';
    } else if (grp.overdueCount > 0) {
      grpStatusClass = 'badge-danger';
      grpStatusLabel = 'Overdue';
    }

    const grpTipKey = `tip_log_grp_${safeGroupKey}`;
    window._ganttTooltips[grpTipKey] = `
      <div style="font-weight: 700; color: #5eead4; font-size: 11px; margin-bottom: 2px;">📋 GRUP KEGIATAN LOG</div>
      <div style="font-weight: 700; font-size: 12.5px; margin-bottom: 5px;">${escapeHtml(grp.groupTitle)}</div>
      <div style="font-size: 11px; color: #cbd5e1; margin-bottom: 2px;">👤 PIC: <strong style="color: #fff;">${escapeHtml(grp.picSummary)}</strong></div>
      <div style="font-size: 11px; color: #cbd5e1; margin-bottom: 2px;">📅 Rentang: <strong style="color: #fff;">${formatGanttDate(grp.startDate)} &rarr; ${formatGanttDate(grp.endDate)}</strong> (${grpMetrics.durationDays} hari)</div>
      <div style="font-size: 11px; color: #cbd5e1;">📊 Progress: <strong style="color: #4ade80;">${grp.progressPercent}%</strong> (${grp.completedCount}/${grp.logs.length} Log Selesai)</div>
    `;

    // Parent Group Row
    rowsHtml += `
      <tr class="gantt-project-header-row" style="height: 32px;">
        <td class="gantt-col-task" style="position: sticky; left: 0; z-index: 10; background: #f8fafc; width: 220px; min-width: 220px; max-width: 220px; box-shadow: 2px 0 4px -2px rgba(0,0,0,0.06); padding: 4px 6px;">
          <div style="display: flex; align-items: center; gap: 4px; overflow: hidden;">
            <button type="button" class="btn-ghost btn-xs" onclick="toggleLogGanttGroupCollapse('${escapeAttr(grp.groupKey)}')" title="${isCollapsed ? 'Buka Log' : 'Tutup Log'}" style="padding: 1px; display: inline-flex; align-items: center; justify-content: center; color: #475569; flex-shrink: 0;">
              <i data-lucide="${isCollapsed ? 'chevron-right' : 'chevron-down'}" style="width: 13px; height: 13px;"></i>
            </button>
            <div style="min-width: 0; flex: 1; overflow: hidden;">
              <div class="font-bold text-main" style="font-size: 11px; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.2;" title="${escapeAttr(grp.groupTitle)}">
                ${escapeHtml(grp.groupTitle)}
              </div>
              <div style="display: flex; align-items: center; gap: 4px; margin-top: 1px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;">
                <span class="badge" style="font-size: 8px; padding: 1px 4px; background: #ccfbf1; color: #0f766e; border: 1px solid #99f6e4; font-weight: 700;">📋 LOG (${grp.logs.length})</span>
              </div>
            </div>
          </div>
        </td>
        <td class="gantt-col-pic" style="position: sticky; left: 220px; z-index: 10; background: #f8fafc; width: 110px; min-width: 110px; max-width: 110px; box-shadow: 2px 0 4px -2px rgba(0,0,0,0.06); padding: 4px 6px;">
          <div style="display: flex; align-items: center; gap: 5px; overflow: hidden;">
            <div style="width: 18px; height: 18px; border-radius: 50%; background: #0f766e; color: #ffffff; display: flex; align-items: center; justify-content: center; font-size: 8.5px; font-weight: 700; flex-shrink: 0;">
              ${getPicAvatar(grp.picSummary)}
            </div>
            <div class="font-bold text-main" style="font-size: 10px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(grp.picSummary)}</div>
          </div>
        </td>
        <td class="gantt-col-schedule" style="position: sticky; left: 330px; z-index: 10; background: #f8fafc; width: 100px; min-width: 100px; max-width: 100px; box-shadow: 2px 0 4px -2px rgba(0,0,0,0.06); padding: 4px 6px;">
          <div style="font-size: 9.5px; font-weight: 700; color: #1e293b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
            ${formatGanttDate(grp.startDate)} &rarr; ${formatGanttDate(grp.endDate)}
          </div>
          <div style="margin-top: 1px;">
            <span class="badge badge-secondary" style="font-size: 8px; padding: 0 4px; font-weight: 600;">${grpMetrics.durationDays}h</span>
          </div>
        </td>
        <td class="gantt-col-status" style="position: sticky; left: 430px; z-index: 10; background: #f8fafc; width: 85px; min-width: 85px; max-width: 85px; box-shadow: 3px 0 6px -2px rgba(0,0,0,0.12); border-right: 2px solid #cbd5e1; padding: 4px 6px;">
          <div style="display: flex; justify-content: space-between; align-items: center; font-size: 9px; margin-bottom: 2px;">
            <span class="badge ${grpStatusClass}" style="font-size: 8px; padding: 1px 3px;">${grpStatusLabel}</span>
            <span class="font-bold font-mono" style="font-size: 8.5px; color: #1e293b;">${grp.progressPercent}%</span>
          </div>
          <div style="height: 3px; background: #e2e8f0; border-radius: 99px; overflow: hidden;">
            <div style="width: ${grp.progressPercent}%; height: 100%; background: ${grp.progressPercent >= 100 ? '#10b981' : '#0d9488'};"></div>
          </div>
        </td>
        <td class="gantt-col-timeline" style="width: ${totalTimelineWidth}px; padding: 0;">
          <div class="gantt-track-canvas" style="width: ${totalTimelineWidth}px; height: 32px;">
            ${weeks.map((w, wIdx) => `
              <div class="gantt-grid-line ${w.isCurrentWeek ? 'current-week-grid' : ''}" style="left: ${wIdx * weekWidth}px; width: ${weekWidth}px;"></div>
            `).join('')}
            ${todayLeftPx >= 0 ? `<div class="gantt-today-line" style="left: ${todayLeftPx}px;"></div>` : ''}
            <div class="gantt-bar-item internal-summary"
                 style="left: ${grpMetrics.leftPx}px; width: ${grpMetrics.widthPx}px; height: 18px; border-radius: 4px;"
                 data-gantt-tip="${grpTipKey}"
                 onclick="toggleLogGanttGroupCollapse('${escapeAttr(grp.groupKey)}')">
              <div class="gantt-bar-progress-fill" style="width: ${grp.progressPercent}%;"></div>
              <span class="gantt-bar-text" style="font-size: 9px; padding: 0 4px;">
                <i data-lucide="clipboard-list" style="width: 10px; height: 10px; flex-shrink: 0;"></i>
                ${grpMetrics.widthPx >= 45 ? `<strong>${escapeHtml(grp.groupTitle)}</strong> (${grp.progressPercent}%)` : ''}
              </span>
            </div>
          </div>
        </td>
      </tr>
    `;

    // Child Log Rows
    if (!isCollapsed) {
      grp.logs.forEach(log => {
        const logMetrics = calcLogBarMetrics(log.startDate, log.endDate);
        let barClass = 'status-in-progress';
        let badgeClass = 'badge-info';
        let statusText = 'Berjalan';

        if (log.isCompleted) {
          barClass = 'status-completed';
          badgeClass = 'badge-success';
          statusText = 'Selesai';
        } else if (log.isOverdue) {
          barClass = 'status-overdue';
          badgeClass = 'badge-danger';
          statusText = 'Overdue';
        } else if (log.isScheduled) {
          barClass = 'status-pending';
          badgeClass = 'badge-warning';
          statusText = 'Terjadwal';
        }

        const hasReport = Boolean(log.report && (log.report.description || log.report.link));
        const logTipKey = `tip_log_item_${log.id}`;
        window._ganttTooltips[logTipKey] = `
          <div style="font-weight: 700; color: #93c5fd; font-size: 11px; margin-bottom: 2px;">📌 ${escapeHtml(log.category)} &bull; ${escapeHtml(log.projectName)}</div>
          <div style="font-weight: 700; font-size: 12.5px; margin-bottom: 5px;">${escapeHtml(log.task)}</div>
          <div style="font-size: 10.5px; color: #cbd5e1; margin-bottom: 2px;">👤 PIC: <strong style="color: #fff;">${escapeHtml(log.pic)}</strong></div>
          <div style="font-size: 10.5px; color: #cbd5e1; margin-bottom: 2px;">📅 Jadwal: <strong style="color: #fff;">${formatGanttDate(log.startDate)} &rarr; ${formatGanttDate(log.endDate)}</strong> (${logMetrics.durationDays} hari)</div>
          <div style="font-size: 10.5px; color: #cbd5e1; margin-bottom: 2px;">⚡ Status: <strong style="color: #facc15;">${escapeHtml(log.status)}</strong></div>
          <div style="font-size: 10.5px; color: ${hasReport ? '#4ade80' : '#94a3b8'}; margin-bottom: 2px;">📄 Laporan: <strong>${hasReport ? 'Sudah Ada Laporan' : 'Belum Ada Laporan (Klik bar untuk input)'}</strong></div>
          ${log.notes ? `<div style="font-size: 10.5px; color: #e2e8f0; margin-top: 4px; border-top: 1px solid rgba(255,255,255,0.12); padding-top: 4px; max-width: 280px; white-space: pre-wrap;">📝 ${escapeHtml(log.notes)}</div>` : ''}
        `;

        rowsHtml += `
          <tr class="gantt-task-row" style="height: 26px;">
            <td class="gantt-col-task" style="position: sticky; left: 0; z-index: 5; background: #ffffff; width: 220px; min-width: 220px; max-width: 220px; padding-left: 16px; box-shadow: 2px 0 4px -2px rgba(0,0,0,0.06); padding-top: 2px; padding-bottom: 2px;">
              <div style="display: flex; align-items: center; gap: 5px; cursor: pointer;" onclick="openDashboardLogDetail('${escapeAttr(log.id)}')" title="${escapeAttr(log.task)}">
                <span style="width: 6px; height: 6px; border-radius: 50%; background: ${log.isCompleted ? '#10b981' : (log.isOverdue ? '#ef4444' : (log.isScheduled ? '#f59e0b' : '#3b82f6'))}; flex-shrink: 0;"></span>
                <span style="font-size: 10.5px; font-weight: 600; color: #1e293b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(log.task)}</span>
                <span class="badge" style="font-size: 8px; padding: 0 4px; background: #f1f5f9; color: #475569; flex-shrink: 0;">${escapeHtml(log.category)}</span>
              </div>
            </td>
            <td class="gantt-col-pic" style="position: sticky; left: 220px; z-index: 5; background: #ffffff; width: 110px; min-width: 110px; max-width: 110px; box-shadow: 2px 0 4px -2px rgba(0,0,0,0.06); padding: 2px 6px;">
              <div style="display: flex; align-items: center; gap: 4px; overflow: hidden;">
                <div style="width: 16px; height: 16px; border-radius: 50%; background: #e0f2fe; color: #0369a1; display: flex; align-items: center; justify-content: center; font-size: 8px; font-weight: 700; flex-shrink: 0;">
                  ${getPicAvatar(log.pic)}
                </div>
                <span style="font-size: 10px; color: #334155; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeAttr(log.pic)}">${escapeHtml(log.pic)}</span>
              </div>
            </td>
            <td class="gantt-col-schedule" style="position: sticky; left: 330px; z-index: 5; background: #ffffff; width: 100px; min-width: 100px; max-width: 100px; box-shadow: 2px 0 4px -2px rgba(0,0,0,0.06); padding: 2px 6px;">
              <div style="font-size: 9px; color: #475569; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                ${formatGanttDate(log.startDate)} &rarr; ${formatGanttDate(log.endDate)}
              </div>
            </td>
            <td class="gantt-col-status" style="position: sticky; left: 430px; z-index: 5; background: #ffffff; width: 85px; min-width: 85px; max-width: 85px; box-shadow: 3px 0 6px -2px rgba(0,0,0,0.12); border-right: 2px solid #cbd5e1; padding: 2px 6px;">
              <span class="badge ${badgeClass}" style="font-size: 8px; padding: 1px 4px; display: inline-block;">${statusText}</span>
            </td>
            <td class="gantt-col-timeline" style="width: ${totalTimelineWidth}px; padding: 0;">
              <div class="gantt-track-canvas" style="width: ${totalTimelineWidth}px; height: 26px;">
                ${weeks.map((w, wIdx) => `
                  <div class="gantt-grid-line ${w.isCurrentWeek ? 'current-week-grid' : ''}" style="left: ${wIdx * weekWidth}px; width: ${weekWidth}px;"></div>
                `).join('')}
                ${todayLeftPx >= 0 ? `<div class="gantt-today-line" style="left: ${todayLeftPx}px;"></div>` : ''}
                <div class="gantt-bar-item ${barClass}"
                     style="left: ${logMetrics.leftPx}px; width: ${logMetrics.widthPx}px; height: 16px; border-radius: 3px; cursor: pointer;"
                     data-gantt-tip="${logTipKey}"
                     onclick="openDashboardLogDetail('${escapeAttr(log.id)}')">
                  <span class="gantt-bar-text" style="font-size: 8.5px; padding: 0 4px;">
                    ${hasReport ? '📄 ' : ''}${log.isCompleted ? '✓' : (log.isOverdue ? '⚠' : (log.isScheduled ? '🕒' : '⚡'))}
                    ${logMetrics.widthPx >= 35 ? `<strong>${escapeHtml(log.task)}</strong>` : ''}
                  </span>
                </div>
              </div>
            </td>
          </tr>
        `;
      });
    }
  });

  container.innerHTML = `
    <table class="gantt-table">
      ${headerHtml}
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>
  `;

  container.onmouseover = function(e) {
    const bar = e.target.closest('[data-gantt-tip]');
    if (bar) {
      const key = bar.getAttribute('data-gantt-tip');
      if (window._ganttTooltips && window._ganttTooltips[key]) {
        showGanttTooltip(e, window._ganttTooltips[key]);
      }
    }
  };
  container.onmousemove = function(e) {
    if (e.target.closest('[data-gantt-tip]')) {
      moveGanttTooltip(e);
    }
  };
  container.onmouseout = function(e) {
    if (e.target.closest('[data-gantt-tip]')) {
      hideGanttTooltip();
    }
  };

  if (window.lucide) lucide.createIcons();
}
window.renderDashboardLogGantt = renderDashboardLogGantt;

// =========================================================
// KEGIATAN HARI INI (CARD & POPUP READ-ONLY SESUAI PIC / ADMIN)
// =========================================================
function getLocalTodayYMD() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function getTodayLogsForCurrentUser(normalizedSourceLogs = null) {
  const todayStr = getLocalTodayYMD();
  const activeUser = typeof getAuthUser === 'function' ? getAuthUser() : null;
  const roleName = typeof getNormalizedRole === 'function' ? getNormalizedRole(activeUser) : (activeUser?.role || 'Member');
  const isAdmin = roleName === 'Administrator';

  const uName = (activeUser?.name || '').trim().toLowerCase();
  const uEmail = (activeUser?.email || '').trim().toLowerCase();

  const rawLogs = normalizedSourceLogs || (Array.isArray(state.activity_logs) ? state.activity_logs : []).map(l => {
    const start = (l.startDate || l.startTime || todayStr).slice(0, 10);
    const end = (l.endDate || l.endTime || start).slice(0, 10);
    const rawStatus = l.status || 'Sedang Berjalan';
    const isCompleted = rawStatus === 'Selesai' || rawStatus === 'Completed';
    const isScheduled = rawStatus === 'Terjadwal' || rawStatus === 'Scheduled';
    const isOverdue = !isCompleted && (rawStatus === 'Overdue' || (end && end < todayStr));
    return {
      ...l,
      startDate: start,
      endDate: end,
      projectName: (l.projectName || '').trim() || 'Kegiatan Operasional UBM',
      category: (l.category || '').trim() || 'Operasional',
      task: (l.task || '').trim() || 'Kegiatan UBM',
      pic: (l.pic || '').trim() || 'Tim UBM',
      status: rawStatus,
      isCompleted,
      isScheduled,
      isOverdue
    };
  });

  // Filter kegiatan yang berlangsung pada hari ini (startDate <= todayStr <= endDate)
  let todayLogs = rawLogs.filter(l => {
    const s = (l.startDate || '').slice(0, 10);
    const e = (l.endDate || s).slice(0, 10);
    if (!s) return false;
    return s <= todayStr && e >= todayStr;
  });

  // Filter berdasarkan PIC/akun jika bukan Administrator
  if (!isAdmin && activeUser) {
    todayLogs = todayLogs.filter(l => {
      const picLower = (l.pic || '').trim().toLowerCase();
      if (!picLower) return false;
      return (
        picLower === uName ||
        picLower === uEmail ||
        (uName.length > 2 && picLower.includes(uName)) ||
        (picLower.length > 2 && uName.includes(picLower))
      );
    });
  }

  return { todayLogs, todayStr, isAdmin, activeUser };
}

function updateTodayLogActivitiesCard(normalizedSourceLogs = null) {
  const { todayLogs, todayStr, isAdmin } = getTodayLogsForCurrentUser(normalizedSourceLogs);
  const elCount = document.getElementById('kpi-log-gantt-today-count');
  const elSub = document.getElementById('kpi-log-gantt-today-sub');
  const elDate = document.getElementById('kpi-log-gantt-today-date');

  const doneCount = todayLogs.filter(l => l.isCompleted).length;
  const pendingCount = todayLogs.length - doneCount;

  if (elCount) elCount.textContent = `${todayLogs.length} Kegiatan`;
  if (elSub) {
    if (todayLogs.length === 0) {
      elSub.textContent = isAdmin ? 'Tidak ada jadwal hari ini' : 'Tidak ada tugas Anda hari ini';
    } else {
      elSub.textContent = `${doneCount} Selesai • ${pendingCount} Belum`;
    }
  }
  if (elDate) {
    elDate.textContent = formatGanttDate(todayStr);
  }
}
window.updateTodayLogActivitiesCard = updateTodayLogActivitiesCard;

function openTodayLogActivitiesModal() {
  const { todayLogs, todayStr, isAdmin, activeUser } = getTodayLogsForCurrentUser();
  const subtitleEl = document.getElementById('today-logs-modal-subtitle');
  const bodyEl = document.getElementById('today-logs-modal-body');
  if (!bodyEl) return;

  const dateObj = new Date(todayStr + 'T00:00:00');
  const formattedToday = !isNaN(dateObj.getTime())
    ? dateObj.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    : todayStr;

  const scopeLabel = isAdmin
    ? 'Semua PIC (Administrator)'
    : `PIC: ${activeUser?.name || 'Akun Anda'}`;

  if (subtitleEl) {
    subtitleEl.textContent = `${formattedToday} • ${scopeLabel}`;
  }

  const doneCount = todayLogs.filter(l => l.isCompleted).length;
  const pendingCount = todayLogs.length - doneCount;

  if (todayLogs.length === 0) {
    bodyEl.innerHTML = `
      <div style="text-align: center; padding: 40px 20px; background: #ffffff; border: 1px dashed #cbd5e1; border-radius: 10px;">
        <i data-lucide="calendar-check" style="width: 44px; height: 44px; color: #94a3b8; margin-bottom: 10px;"></i>
        <div style="font-size: 14.5px; font-weight: 700; color: #1e293b; margin-bottom: 4px;">Tidak Ada Kegiatan untuk Hari Ini</div>
        <div style="font-size: 12px; color: #64748b;">
          ${isAdmin
            ? 'Belum ada log kegiatan yang dijadwalkan untuk tanggal hari ini.'
            : `Tidak ada log kegiatan yang ditugaskan kepada <strong>${escapeHtml(activeUser?.name || 'Anda')}</strong> pada tanggal hari ini.`}
        </div>
      </div>
    `;
  } else {
    const listItemsHtml = todayLogs.map((log, idx) => {
      let statusBadge = '';
      if (log.isCompleted) {
        statusBadge = `<span class="badge badge-success" style="font-size: 11px; padding: 3px 9px; display: inline-flex; align-items: center; gap: 4px;"><i data-lucide="check-circle-2" style="width: 12px; height: 12px;"></i> Selesai</span>`;
      } else if (log.isOverdue) {
        statusBadge = `<span class="badge badge-danger" style="font-size: 11px; padding: 3px 9px; display: inline-flex; align-items: center; gap: 4px; background: #fff1f2; color: #be123c; border: 1px solid #fecdd3;"><i data-lucide="alert-triangle" style="width: 12px; height: 12px;"></i> Overdue</span>`;
      } else if (log.isScheduled) {
        statusBadge = `<span class="badge badge-warning" style="font-size: 11px; padding: 3px 9px; display: inline-flex; align-items: center; gap: 4px;"><i data-lucide="calendar" style="width: 12px; height: 12px;"></i> Terjadwal</span>`;
      } else {
        statusBadge = `<span class="badge badge-info" style="font-size: 11px; padding: 3px 9px; display: inline-flex; align-items: center; gap: 4px;"><i data-lucide="play-circle" style="width: 12px; height: 12px;"></i> Sedang Berjalan</span>`;
      }

      const hasReport = Boolean(log.report && (log.report.description || log.report.link));
      const reportTimeStr = log.report?.updatedAt
        ? new Date(log.report.updatedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
        : '';

      return `
        <li style="list-style: none; background: #ffffff; border: 1px solid ${log.isCompleted ? '#bbf7d0' : '#e2e8f0'}; border-left: 4px solid ${log.isCompleted ? '#16a34a' : (log.isOverdue ? '#e11d48' : (log.isScheduled ? '#f59e0b' : '#2563eb'))}; border-radius: 8px; padding: 12px 14px; box-shadow: 0 1px 2px rgba(0,0,0,0.03);">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; flex-wrap: wrap;">
            <div style="flex: 1; min-width: 220px;">
              <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-bottom: 4px;">
                <span style="font-size: 11px; font-weight: 700; color: #64748b;">#${idx + 1}</span>
                <span class="badge" style="font-size: 10px; padding: 1px 6px; background: #e0e7ff; color: #3730a3; font-weight: 600;">${escapeHtml(log.projectName)}</span>
                <span class="badge" style="font-size: 10px; padding: 1px 6px; background: #f1f5f9; color: #475569;">${escapeHtml(log.category)}</span>
              </div>
              <div style="font-size: 13.5px; font-weight: 700; color: #0f172a; line-height: 1.35;">${escapeHtml(log.task)}</div>
              <div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-top: 6px; font-size: 11.5px; color: #475569;">
                <span style="display: inline-flex; align-items: center; gap: 4px;"><i data-lucide="user" style="width: 12px; height: 12px; color: #0284c7;"></i> <strong>${escapeHtml(log.pic)}</strong></span>
                <span style="display: inline-flex; align-items: center; gap: 4px;"><i data-lucide="calendar" style="width: 12px; height: 12px; color: #64748b;"></i> ${formatGanttDate(log.startDate)} &rarr; ${formatGanttDate(log.endDate)}</span>
              </div>
            </div>
            <div style="flex-shrink: 0;">
              ${statusBadge}
            </div>
          </div>

          ${log.isCompleted ? `
            <div style="margin-top: 10px; padding: 9px 12px; background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 6px; font-size: 11.5px; color: #166534;">
              <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px; font-weight: 700; margin-bottom: ${hasReport ? '4px' : '0'};">
                <span style="display: inline-flex; align-items: center; gap: 5px;">
                  <i data-lucide="file-check-2" style="width: 13px; height: 13px; color: #16a34a;"></i>
                  <span>Informasi Selesai: Kegiatan & laporan telah diselesaikan</span>
                </span>
                ${reportTimeStr ? `<span style="font-size: 10.5px; font-weight: 500; color: #15803d;">${reportTimeStr}</span>` : ''}
              </div>
              ${log.report?.description ? `<div style="color: #1e293b; line-height: 1.45; white-space: pre-wrap; margin-top: 3px;">${escapeHtml(log.report.description)}</div>` : ''}
              ${log.report?.link ? `
                <div style="margin-top: 5px;">
                  <a href="${escapeAttr(log.report.link.startsWith('http') ? log.report.link : 'https://' + log.report.link)}" target="_blank" rel="noopener noreferrer" style="color: #2563eb; font-weight: 600; text-decoration: underline; display: inline-flex; align-items: center; gap: 4px; font-size: 11px;">
                    <i data-lucide="external-link" style="width: 11px; height: 11px;"></i>
                    <span>Buka Bukti / Link Laporan</span>
                  </a>
                </div>
              ` : ''}
            </div>
          ` : (hasReport ? `
            <div style="margin-top: 10px; padding: 8px 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; font-size: 11.5px; color: #334155;">
              <div style="font-weight: 700; color: #0284c7; margin-bottom: 3px;">Catatan Laporan Sementara:</div>
              ${log.report?.description ? `<div style="line-height: 1.45; white-space: pre-wrap;">${escapeHtml(log.report.description)}</div>` : ''}
              ${log.report?.link ? `<div style="margin-top: 4px;"><a href="${escapeAttr(log.report.link.startsWith('http') ? log.report.link : 'https://' + log.report.link)}" target="_blank" rel="noopener noreferrer" style="color: #2563eb; font-size: 11px;">🔗 ${escapeHtml(log.report.link)}</a></div>` : ''}
            </div>
          ` : '')}
        </li>
      `;
    }).join('');

    bodyEl.innerHTML = `
      <div style="display: flex; gap: 10px; margin-bottom: 14px; flex-wrap: wrap;">
        <div style="flex: 1; min-width: 130px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 12px;">
          <div style="font-size: 10.5px; color: #64748b; font-weight: 600; text-transform: uppercase;">Total Hari Ini</div>
          <div style="font-size: 16px; font-weight: 800; color: #0f172a; margin-top: 2px;">${todayLogs.length} Kegiatan</div>
        </div>
        <div style="flex: 1; min-width: 130px; background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 8px 12px;">
          <div style="font-size: 10.5px; color: #15803d; font-weight: 600; text-transform: uppercase;">Sudah Selesai</div>
          <div style="font-size: 16px; font-weight: 800; color: #16a34a; margin-top: 2px;">${doneCount} Selesai</div>
        </div>
        <div style="flex: 1; min-width: 130px; background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 8px 12px;">
          <div style="font-size: 10.5px; color: #b45309; font-weight: 600; text-transform: uppercase;">Harus Diselesaikan</div>
          <div style="font-size: 16px; font-weight: 800; color: #d97706; margin-top: 2px;">${pendingCount} Belum Selesai</div>
        </div>
      </div>

      <ul style="margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px;">
        ${listItemsHtml}
      </ul>
    `;
  }

  openModal('modal-dashboard-today-logs');
  if (window.lucide) lucide.createIcons();
}
window.openTodayLogActivitiesModal = openTodayLogActivitiesModal;

// =========================================================
// WORKLOAD TIM & PIC (TAB WORKLOAD DI HALAMAN DASHBOARD)
// =========================================================
function isUserMatchNameOrEmail(candidate, user) {
  if (!candidate || !user) return false;
  const c = String(candidate).trim().toLowerCase();
  if (!c || c === 'belum diassign' || c === '-') return false;
  const uName = (user.name || '').trim().toLowerCase();
  const uEmail = (user.email || '').trim().toLowerCase();
  if (uEmail && (c === uEmail || c.includes(uEmail) || uEmail.includes(c))) return true;
  if (uName && (c === uName || (uName.length > 2 && c.includes(uName)) || (c.length > 2 && uName.includes(c)))) return true;
  return false;
}

function isAcademicDegreeToken(token) {
  const t = String(token || '').trim();
  if (!t || t.length > 24) return false;
  // Gelar dengan titik (misal: M.Kom., S.T., S.Kom., M.T., A.Md.T., Ph.D., S.Tr.Kom., M.Sc., S.Pd.I., Drs., Dr.)
  if (/^(?:[A-Za-z]{1,4}\.){1,5}[A-Za-z]{0,4}\.?$/.test(t) && t.includes('.')) {
    return true;
  }
  // Gelar umum tanpa titik (misal: SE, ST, MT, MM, SH, SS, SP, SKM, SKom, MKom, SPd, MPd, SSi, MSi, SAk, MAk, MBA, MSc, BSc, PhD, BEng, MEng, AMd, Akt, Apt, Ns, Gr, Psikolog)
  if (/^(?:SE|ST|MT|MM|SH|SS|SP|SKM|SKom|MKom|SPd|MPd|SSi|MSi|SAk|MAk|SSos|MSos|SIKom|MIKom|STrT|STrKom|MBA|MSc|BSc|PhD|BEng|MEng|AMd|Akt|Apt|Ns|Gr|Psikolog)$/i.test(t)) {
    return true;
  }
  return false;
}

function splitPicNames(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map(p => (typeof p === 'string' ? p.trim() : (p?.name || '').trim())).filter(Boolean);
  }
  const str = String(raw).trim();
  if (!str) return [];

  // Jika cocok persis dengan nama user yang terdaftar di state.users, jangan di-split
  const knownUsers = (typeof state !== 'undefined' && Array.isArray(state.users)) ? state.users : [];
  const lowerStr = str.toLowerCase();
  if (knownUsers.some(u => u && u.name && u.name.trim().toLowerCase() === lowerStr)) {
    return [str];
  }

  const parts = str.split(',').map(s => s.trim()).filter(Boolean);
  const result = [];
  parts.forEach(part => {
    if (result.length > 0 && isAcademicDegreeToken(part)) {
      // Gabungkan gelar di belakang nama ke entri nama sebelumnya
      result[result.length - 1] = `${result[result.length - 1]}, ${part}`;
    } else {
      result.push(part);
    }
  });
  return result;
}
window.splitPicNames = splitPicNames;

function getProjectAllMemberNames(proj) {
  const names = new Set();
  if (!proj) return names;
  if (proj.projectLead && proj.projectLead !== 'Belum diassign') {
    names.add(String(proj.projectLead).trim());
  }
  if (Array.isArray(proj.team)) {
    proj.team.forEach(m => {
      const n = typeof m === 'string' ? m.trim() : (m?.name || '').trim();
      if (n) names.add(n);
    });
  }
  const tasks = (Array.isArray(proj.tasks) && proj.tasks.length > 0)
    ? proj.tasks
    : (Array.isArray(proj.milestones) ? proj.milestones : []);
  tasks.forEach(ms => {
    if (!ms) return;
    const pics = splitPicNames(Array.isArray(ms.pics) && ms.pics.length > 0 ? ms.pics : ms.pic);
    pics.forEach(p => names.add(p));
  });
  return names;
}

function getWorkloadAccessContext() {
  const activeUser = typeof getAuthUser === 'function' ? getAuthUser() : null;
  const roleName = typeof getNormalizedRole === 'function' ? getNormalizedRole(activeUser) : (activeUser?.role || 'Member');
  const isAdmin = roleName === 'Administrator';
  const projects = Array.isArray(state.projects) ? state.projects : [];
  const logs = Array.isArray(state.activity_logs) ? state.activity_logs : [];

  if (!activeUser) {
    return { activeUser: null, isAdmin: false, isPic: false, allowedProjectIds: new Set(), allowedTeamNames: new Set() };
  }

  if (isAdmin) {
    return { activeUser, isAdmin: true, isPic: true, allowedProjectIds: null, allowedTeamNames: null };
  }

  // Cek project mana saja yang melibatkan user sebagai Lead / Team / Task PIC
  const allowedProjectIds = new Set();
  const allowedTeamNames = new Set();
  if (activeUser.name) allowedTeamNames.add(activeUser.name.trim().toLowerCase());
  if (activeUser.email) allowedTeamNames.add(activeUser.email.trim().toLowerCase());

  let isPic = false;
  projects.forEach(p => {
    const memberNames = getProjectAllMemberNames(p);
    let userInProj = false;
    memberNames.forEach(n => {
      if (isUserMatchNameOrEmail(n, activeUser)) userInProj = true;
    });
    if (userInProj) {
      isPic = true;
      if (p.id) allowedProjectIds.add(p.id);
      if (p.orderId) allowedProjectIds.add(p.orderId);
      memberNames.forEach(n => allowedTeamNames.add(n.toLowerCase()));
    }
  });

  // Cek apakah user menjadi PIC di activity_logs
  logs.forEach(l => {
    const pics = splitPicNames(l.pic);
    if (pics.some(n => isUserMatchNameOrEmail(n, activeUser))) {
      isPic = true;
    }
  });

  return { activeUser, isAdmin: false, isPic, allowedProjectIds, allowedTeamNames };
}

function canAccessWorkloadTab() {
  const ctx = getWorkloadAccessContext();
  return Boolean(ctx.isAdmin || ctx.isPic);
}
window.canAccessWorkloadTab = canAccessWorkloadTab;

function updateWorkloadTabVisibility() {
  const btn = document.getElementById('tab-btn-dashboard-workload');
  if (!btn) return;
  const allowed = canAccessWorkloadTab();
  btn.style.display = allowed ? 'inline-flex' : 'none';
}
window.updateWorkloadTabVisibility = updateWorkloadTabVisibility;

function normalizeWorkloadStatus(rawStatus, dueDateStr) {
  const todayStr = getLocalTodayYMD();
  const s = String(rawStatus || '').trim();
  const lower = s.toLowerCase();
  if (lower === 'completed' || lower === 'selesai' || lower === 'done') {
    return 'Selesai';
  }
  const cleanDue = dueDateStr && dueDateStr !== '-' ? String(dueDateStr).slice(0, 10) : '';
  if (lower === 'overdue' || (cleanDue && cleanDue < todayStr)) {
    return 'Overdue';
  }
  if (lower === 'in progress' || lower === 'sedang berjalan' || lower === 'progress') {
    return 'Sedang Berjalan';
  }
  return 'Terjadwal / Pending';
}

function collectWorkloadEntries() {
  const ctx = getWorkloadAccessContext();
  if (!ctx.isAdmin && !ctx.isPic) return [];

  const projects = Array.isArray(state.projects) ? state.projects : [];
  const logs = Array.isArray(state.activity_logs) ? state.activity_logs : [];
  const entries = [];

  // 1. Ambil beban kerja dari Project & Task
  projects.forEach(p => {
    if (!ctx.isAdmin) {
      const inAllowed = (p.id && ctx.allowedProjectIds.has(p.id)) || (p.orderId && ctx.allowedProjectIds.has(p.orderId));
      if (!inAllowed) return;
    }

    const projName = p.projectName || p.customerName || p.id || 'Project UBM';
    const tasks = (Array.isArray(p.tasks) && p.tasks.length > 0)
      ? p.tasks
      : (Array.isArray(p.milestones) ? p.milestones : []);
    const validTasks = tasks.filter(t => t && (t.title || t.name));

    if (validTasks.length > 0) {
      validTasks.forEach(ms => {
        let pics = splitPicNames(Array.isArray(ms.pics) && ms.pics.length > 0 ? ms.pics : ms.pic);
        if (pics.length === 0 && p.projectLead && p.projectLead !== 'Belum diassign') {
          pics = [p.projectLead.trim()];
        }
        if (pics.length === 0) pics = ['Belum diassign'];

        const start = (ms.startDate || p.startDate || '').slice(0, 10);
        const end = (ms.dueDate || p.dueDate || start).slice(0, 10);
        const normStatus = normalizeWorkloadStatus(ms.status, end);

        pics.forEach(picName => {
          entries.push({
            picName,
            source: 'Project',
            sourceId: p.id,
            taskId: ms.id || '',
            projectName: projName,
            taskName: ms.title || ms.name || 'Tahapan Task',
            startDate: start,
            endDate: end,
            rawStatus: ms.status || 'Pending',
            status: normStatus
          });
        });
      });
    } else {
      // Project belum punya rincian task -> tetap hitung beban Project Lead / Team
      const pics = new Set();
      if (p.projectLead && p.projectLead !== 'Belum diassign') pics.add(p.projectLead.trim());
      if (Array.isArray(p.team)) {
        p.team.forEach(m => {
          const n = typeof m === 'string' ? m.trim() : (m?.name || '').trim();
          if (n) pics.add(n);
        });
      }
      if (pics.size === 0) pics.add('Belum diassign');

      const start = (p.startDate || '').slice(0, 10);
      const end = (p.dueDate || p.endDate || start).slice(0, 10);
      const normStatus = normalizeWorkloadStatus(p.status, end);

      pics.forEach(picName => {
        entries.push({
          picName,
          source: 'Project',
          sourceId: p.id,
          taskId: '',
          projectName: projName,
          taskName: `Penanggung Jawab Project (${p.status || 'Planning'})`,
          startDate: start,
          endDate: end,
          rawStatus: p.status || 'Planning',
          status: normStatus
        });
      });
    }
  });

  // 2. Ambil beban kerja dari Log Kegiatan
  const allowedProjectNamesLower = new Set(
    projects
      .filter(p => ctx.isAdmin || (p.id && ctx.allowedProjectIds.has(p.id)) || (p.orderId && ctx.allowedProjectIds.has(p.orderId)))
      .map(p => String(p.projectName || '').trim().toLowerCase())
      .filter(Boolean)
  );

  logs.forEach(l => {
    const pics = splitPicNames(l.pic);
    const effectivePics = pics.length > 0 ? pics : ['Tim UBM'];
    const logProjLower = String(l.projectName || '').trim().toLowerCase();

    if (!ctx.isAdmin) {
      const picMatchesTeam = effectivePics.some(n => {
        const nl = n.toLowerCase();
        if (ctx.allowedTeamNames.has(nl)) return true;
        return Array.from(ctx.allowedTeamNames).some(tn => (tn.length > 2 && nl.includes(tn)) || (nl.length > 2 && tn.includes(nl)));
      });
      const projMatchesAllowed = logProjLower && allowedProjectNamesLower.has(logProjLower);
      if (!picMatchesTeam && !projMatchesAllowed) return;
    }

    const start = (l.startDate || l.startTime || '').slice(0, 10);
    const end = (l.endDate || l.endTime || start).slice(0, 10);
    const normStatus = normalizeWorkloadStatus(l.status, end);

    effectivePics.forEach(picName => {
      entries.push({
        picName,
        source: 'Log',
        sourceId: l.id,
        taskId: l.id,
        projectName: (l.projectName || '').trim() || 'Kegiatan Operasional UBM',
        taskName: (l.task || '').trim() || 'Kegiatan Log',
        startDate: start,
        endDate: end,
        rawStatus: l.status || 'Sedang Berjalan',
        status: normStatus
      });
    });
  });

  return entries;
}

function selectWorkloadPicFilter(picName) {
  const picSelect = document.getElementById('workload-pic-filter');
  if (picSelect) {
    picSelect.value = picName;
  }
  renderDashboardWorkload();
}
window.selectWorkloadPicFilter = selectWorkloadPicFilter;

function resetDashboardWorkloadFilters() {
  const searchEl = document.getElementById('workload-search-input');
  const picEl = document.getElementById('workload-pic-filter');
  const statusEl = document.getElementById('workload-status-filter');
  const sourceEl = document.getElementById('workload-source-filter');
  if (searchEl) searchEl.value = '';
  if (picEl) picEl.value = 'ALL';
  if (statusEl) statusEl.value = 'ALL';
  if (sourceEl) sourceEl.value = 'ALL';
  renderDashboardWorkload();
}
window.resetDashboardWorkloadFilters = resetDashboardWorkloadFilters;

function renderDashboardWorkload() {
  updateWorkloadTabVisibility();
  const ctx = getWorkloadAccessContext();
  const allEntries = collectWorkloadEntries();

  // Populate PIC filter dropdown (preserve selection)
  const picSelect = document.getElementById('workload-pic-filter');
  const uniquePics = Array.from(new Set(allEntries.map(e => e.picName).filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, 'id'));

  if (picSelect) {
    const prevVal = picSelect.value || 'ALL';
    picSelect.innerHTML = `<option value="ALL">Semua PIC (${uniquePics.length})</option>` +
      uniquePics.map(name => `<option value="${escapeAttr(name)}">${escapeHtml(name)}</option>`).join('');
    if (prevVal === 'ALL' || uniquePics.includes(prevVal)) {
      picSelect.value = prevVal;
    } else {
      picSelect.value = 'ALL';
    }
  }

  // Update tab badge (jumlah pekerjaan aktif = belum selesai)
  const activeAllCount = allEntries.filter(e => e.status !== 'Selesai').length;
  const badgeTab = document.getElementById('badge-dashboard-workload-count');
  if (badgeTab) badgeTab.textContent = activeAllCount;

  // Read filters
  const searchQuery = (document.getElementById('workload-search-input')?.value || '').trim().toLowerCase();
  const picFilter = document.getElementById('workload-pic-filter')?.value || 'ALL';
  const statusFilter = document.getElementById('workload-status-filter')?.value || 'ALL';
  const sourceFilter = document.getElementById('workload-source-filter')?.value || 'ALL';

  let filtered = allEntries;
  if (picFilter !== 'ALL') {
    filtered = filtered.filter(e => e.picName === picFilter);
  }
  if (statusFilter !== 'ALL') {
    filtered = filtered.filter(e => e.status === statusFilter);
  }
  if (sourceFilter !== 'ALL') {
    filtered = filtered.filter(e => e.source === sourceFilter);
  }
  if (searchQuery) {
    filtered = filtered.filter(e =>
      e.picName.toLowerCase().includes(searchQuery) ||
      e.projectName.toLowerCase().includes(searchQuery) ||
      e.taskName.toLowerCase().includes(searchQuery) ||
      e.status.toLowerCase().includes(searchQuery) ||
      e.source.toLowerCase().includes(searchQuery)
    );
  }

  // KPI Cards (berdasarkan hasil filter aktif)
  const filteredPics = new Set(filtered.map(e => e.picName));
  const projCount = filtered.filter(e => e.source === 'Project').length;
  const logCount = filtered.filter(e => e.source === 'Log').length;
  const activeCount = filtered.filter(e => e.status === 'Sedang Berjalan' || e.status === 'Terjadwal / Pending' || e.status === 'Overdue').length;
  const overdueCount = filtered.filter(e => e.status === 'Overdue').length;
  const completedCount = filtered.filter(e => e.status === 'Selesai').length;
  const compPct = filtered.length > 0 ? Math.round((completedCount / filtered.length) * 100) : 0;

  const elPicCount = document.getElementById('kpi-workload-pic-count');
  const elScope = document.getElementById('kpi-workload-scope-label');
  const elTotal = document.getElementById('kpi-workload-total-items');
  const elSrcBreak = document.getElementById('kpi-workload-source-breakdown');
  const elActive = document.getElementById('kpi-workload-active-items');
  const elOverdueSub = document.getElementById('kpi-workload-overdue-sub');
  const elComp = document.getElementById('kpi-workload-completed-items');
  const elCompPct = document.getElementById('kpi-workload-completed-percent');
  const elSummaryBadge = document.getElementById('workload-result-summary-badge');
  const elDetailBadge = document.getElementById('workload-detail-count-badge');

  if (elPicCount) elPicCount.textContent = `${filteredPics.size} PIC`;
  if (elScope) elScope.textContent = ctx.isAdmin ? 'Semua Tim (Administrator)' : `Tim & Tugas ${ctx.activeUser?.name || 'PIC'}`;
  if (elTotal) elTotal.textContent = `${filtered.length} Pekerjaan`;
  if (elSrcBreak) elSrcBreak.textContent = `${projCount} Project • ${logCount} Log`;
  if (elActive) elActive.textContent = `${activeCount} Aktif`;
  if (elOverdueSub) elOverdueSub.textContent = overdueCount > 0 ? `${overdueCount} Overdue` : 'Tidak ada overdue';
  if (elComp) elComp.textContent = `${completedCount} Selesai`;
  if (elCompPct) elCompPct.textContent = `${compPct}% Tuntas`;
  if (elSummaryBadge) elSummaryBadge.textContent = `Menampilkan ${filtered.length} pekerjaan dari ${filteredPics.size} PIC`;
  if (elDetailBadge) elDetailBadge.textContent = `${filtered.length} Pekerjaan`;

  // 1. Hitung Rekap Beban Kerja per PIC (untuk Grafik & Tabel Rekap)
  const picMap = new Map();
  filtered.forEach(e => {
    if (!picMap.has(e.picName)) {
      picMap.set(e.picName, {
        picName: e.picName,
        projectIds: new Set(),
        logIds: new Set(),
        inProgress: 0,
        scheduled: 0,
        overdue: 0,
        completed: 0
      });
    }
    const rec = picMap.get(e.picName);
    if (e.source === 'Project') rec.projectIds.add(e.sourceId);
    else rec.logIds.add(e.sourceId);

    if (e.status === 'Sedang Berjalan') rec.inProgress++;
    else if (e.status === 'Terjadwal / Pending') rec.scheduled++;
    else if (e.status === 'Overdue') rec.overdue++;
    else if (e.status === 'Selesai') rec.completed++;
  });

  const summaryRows = Array.from(picMap.values()).sort((a, b) => {
    const aActive = a.inProgress + a.scheduled + a.overdue;
    const bActive = b.inProgress + b.scheduled + b.overdue;
    if (bActive !== aActive) return bActive - aActive;
    return a.picName.localeCompare(b.picName, 'id');
  });

  // 1A. Render Grafik Jumlah Project & Log per Nama PIC
  const chartContainer = document.getElementById('workload-pic-bar-chart');
  if (chartContainer) {
    if (summaryRows.length === 0) {
      chartContainer.innerHTML = `
        <div style="text-align: center; padding: 28px 16px; color: #94a3b8; font-size: 12.5px;">
          Tidak ada data grafik yang sesuai dengan filter pencarian.
        </div>
      `;
    } else {
      const maxBarVal = Math.max(1, ...summaryRows.map(r => Math.max(r.projectIds.size, r.logIds.size)));
      chartContainer.innerHTML = summaryRows.map(rec => {
        const pCount = rec.projectIds.size;
        const lCount = rec.logIds.size;
        const totalItems = pCount + lCount;
        const pPct = pCount > 0 ? Math.max(4, Math.round((pCount / maxBarVal) * 100)) : 0;
        const lPct = lCount > 0 ? Math.max(4, Math.round((lCount / maxBarVal) * 100)) : 0;
        const isSelected = picFilter === rec.picName;

        return `
          <div onclick="selectWorkloadPicFilter('${escapeAttr(isSelected ? 'ALL' : rec.picName)}')"
               title="Klik untuk filter pekerjaan ${escapeAttr(rec.picName)}"
               style="display: grid; grid-template-columns: 230px 1fr 78px; gap: 12px; align-items: center; padding: 8px 12px; border-radius: 8px; border: 1px solid ${isSelected ? '#c4b5fd' : '#f1f5f9'}; background: ${isSelected ? '#f5f3ff' : '#f8fafc'}; cursor: pointer; transition: all 0.15s ease;">
            <!-- Nama PIC -->
            <div style="display: flex; align-items: center; gap: 8px; min-width: 0;">
              <div style="width: 26px; height: 26px; border-radius: 50%; background: #4f46e5; color: #fff; display: flex; align-items: center; justify-content: center; font-size: 10px; font-weight: 700; flex-shrink: 0;">
                ${getPicAvatar(rec.picName)}
              </div>
              <span style="font-size: 12px; font-weight: 700; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeAttr(rec.picName)}">
                ${escapeHtml(rec.picName)}
              </span>
            </div>

            <!-- Dual Bars: Project & Log -->
            <div style="display: flex; flex-direction: column; gap: 5px;">
              <div style="display: flex; align-items: center; gap: 8px;">
                <div style="flex: 1; height: 14px; background: #e2e8f0; border-radius: 99px; overflow: hidden;">
                  <div style="width: ${pPct}%; height: 100%; background: linear-gradient(90deg, #4f46e5, #6366f1); border-radius: 99px; transition: width 0.3s ease;"></div>
                </div>
                <span style="width: 68px; font-size: 11px; font-weight: 700; color: #4338ca; text-align: right; white-space: nowrap;">${pCount} Project</span>
              </div>
              <div style="display: flex; align-items: center; gap: 8px;">
                <div style="flex: 1; height: 14px; background: #e2e8f0; border-radius: 99px; overflow: hidden;">
                  <div style="width: ${lPct}%; height: 100%; background: linear-gradient(90deg, #0d9488, #14b8a6); border-radius: 99px; transition: width 0.3s ease;"></div>
                </div>
                <span style="width: 68px; font-size: 11px; font-weight: 700; color: #0f766e; text-align: right; white-space: nowrap;">${lCount} Log</span>
              </div>
            </div>

            <!-- Total Pill -->
            <div style="text-align: right;">
              <span class="badge" style="background: #ffffff; color: #1e293b; border: 1px solid #cbd5e1; font-size: 11px; font-weight: 700; padding: 3px 8px;">
                ${totalItems} Total
              </span>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  // 1B. Render Rekap Beban Kerja per PIC
  const summaryTbody = document.getElementById('table-workload-pic-summary-body');
  if (summaryTbody) {

    if (summaryRows.length === 0) {
      summaryTbody.innerHTML = `
        <tr>
          <td colspan="9" class="text-center text-muted" style="padding: 28px 16px;">
            Tidak ada data PIC yang sesuai dengan filter pencarian.
          </td>
        </tr>
      `;
    } else {
      summaryTbody.innerHTML = summaryRows.map((rec, idx) => {
        const activeLoad = rec.inProgress + rec.scheduled + rec.overdue;
        let loadBadge = '<span class="badge badge-success" style="font-size: 10.5px;">🟢 Ringan (Siap Tugas)</span>';
        if (activeLoad >= 6 || rec.overdue >= 2) {
          loadBadge = '<span class="badge badge-danger" style="font-size: 10.5px;">🔴 Padat</span>';
        } else if (activeLoad >= 3) {
          loadBadge = '<span class="badge badge-warning" style="font-size: 10.5px;">🟡 Normal</span>';
        } else if (activeLoad === 0) {
          loadBadge = '<span class="badge" style="background: #f0fdf4; color: #15803d; border: 1px solid #bbf7d0; font-size: 10.5px;">✅ Tersedia</span>';
        }

        const isSelected = picFilter === rec.picName;
        return `
          <tr onclick="selectWorkloadPicFilter('${escapeAttr(isSelected ? 'ALL' : rec.picName)}')" style="cursor: pointer; ${isSelected ? 'background: #ede9fe;' : ''}" title="Klik untuk filter detail pekerjaan ${escapeAttr(rec.picName)}">
            <td style="text-align: center; font-size: 11.5px; color: #64748b; font-weight: 600;">${idx + 1}</td>
            <td>
              <div style="display: flex; align-items: center; gap: 8px;">
                <div style="width: 26px; height: 26px; border-radius: 50%; background: #6d28d9; color: #fff; display: flex; align-items: center; justify-content: center; font-size: 10px; font-weight: 700; flex-shrink: 0;">
                  ${getPicAvatar(rec.picName)}
                </div>
                <span style="font-weight: 700; color: #0f172a; font-size: 12.5px;">${escapeHtml(rec.picName)}</span>
              </div>
            </td>
            <td style="text-align: center; font-weight: 700; color: #4f46e5;">${rec.projectIds.size}</td>
            <td style="text-align: center; font-weight: 700; color: #0f766e;">${rec.logIds.size}</td>
            <td style="text-align: center;"><span class="badge badge-info" style="font-size: 11px;">${rec.inProgress}</span></td>
            <td style="text-align: center;"><span class="badge badge-warning" style="font-size: 11px;">${rec.scheduled}</span></td>
            <td style="text-align: center;"><span class="badge ${rec.overdue > 0 ? 'badge-danger' : 'badge-secondary'}" style="font-size: 11px;">${rec.overdue}</span></td>
            <td style="text-align: center;"><span class="badge badge-success" style="font-size: 11px;">${rec.completed}</span></td>
            <td style="text-align: center;">${loadBadge}</td>
          </tr>
        `;
      }).join('');
    }
  }

  // 2. Render Tabel Detail Daftar Pekerjaan PIC
  const detailTbody = document.getElementById('table-workload-detail-body');
  if (detailTbody) {
    if (filtered.length === 0) {
      detailTbody.innerHTML = `
        <tr>
          <td colspan="7" class="text-center text-muted" style="padding: 34px 16px;">
            <div style="display: flex; flex-direction: column; align-items: center; gap: 6px;">
              <i data-lucide="search-x" style="width: 30px; height: 30px; color: #94a3b8;"></i>
              <div style="font-weight: 700; color: #475569; font-size: 13px;">Tidak Ada Pekerjaan Ditemukan</div>
              <div style="font-size: 11.5px; color: #94a3b8;">Ubah kata kunci pencarian atau filter nama PIC & status pengerjaan.</div>
            </div>
          </td>
        </tr>
      `;
    } else {
      detailTbody.innerHTML = filtered.map((item, idx) => {
        let statusBadge = '<span class="badge badge-warning" style="font-size: 11px;">🟡 Terjadwal / Pending</span>';
        if (item.status === 'Selesai') {
          statusBadge = '<span class="badge badge-success" style="font-size: 11px;">🟢 Selesai</span>';
        } else if (item.status === 'Overdue') {
          statusBadge = '<span class="badge badge-danger" style="font-size: 11px;">🔴 Overdue</span>';
        } else if (item.status === 'Sedang Berjalan') {
          statusBadge = '<span class="badge badge-info" style="font-size: 11px;">🔵 Sedang Berjalan</span>';
        }

        const sourceBadge = item.source === 'Project'
          ? '<span class="badge" style="background: #e0e7ff; color: #3730a3; border: 1px solid #c7d2fe; font-size: 10.5px; font-weight: 700;">📦 Project</span>'
          : '<span class="badge" style="background: #ccfbf1; color: #0f766e; border: 1px solid #99f6e4; font-size: 10.5px; font-weight: 700;">📋 Log</span>';

        const clickHandler = item.source === 'Project'
          ? `openGanttMilestoneDetail('${escapeAttr(item.sourceId)}', '${escapeAttr(item.taskId)}')`
          : `openDashboardLogDetail('${escapeAttr(item.sourceId)}')`;

        return `
          <tr onclick="${clickHandler}" style="cursor: pointer; transition: background-color 0.15s ease;" title="Klik untuk membuka detail & laporan pekerjaan">
            <td style="text-align: center; font-size: 11.5px; color: #64748b; font-weight: 600;">${idx + 1}</td>
            <td>
              <div style="display: flex; align-items: center; gap: 7px;">
                <div style="width: 24px; height: 24px; border-radius: 50%; background: ${item.source === 'Project' ? '#4f46e5' : '#0d9488'}; color: #fff; display: flex; align-items: center; justify-content: center; font-size: 9.5px; font-weight: 700; flex-shrink: 0;">
                  ${getPicAvatar(item.picName)}
                </div>
                <span style="font-weight: 700; color: #0f172a; font-size: 12px;">${escapeHtml(item.picName)}</span>
              </div>
            </td>
            <td style="text-align: center;">${sourceBadge}</td>
            <td style="font-size: 12px; font-weight: 600; color: #1e293b;">${escapeHtml(item.projectName)}</td>
            <td style="font-size: 12.5px; font-weight: 600; color: #0f172a;">${escapeHtml(item.taskName)}</td>
            <td style="font-size: 11.5px; color: #475569; white-space: nowrap;">
              ${formatGanttDate(item.startDate)} &rarr; ${formatGanttDate(item.endDate)}
            </td>
            <td style="text-align: center;">${statusBadge}</td>
          </tr>
        `;
      }).join('');
    }
  }

  if (window.lucide) lucide.createIcons();
}
window.renderDashboardWorkload = renderDashboardWorkload;


