const $ = selector => document.querySelector(selector)

const state = {
  currentUser: null,
  adminUsers: [],
  issues: [],
  issuesCheckedAt: '',
  issueDetail: null,
  issuePreview: null,
  issueSelection: new Set(),
  editingRevision: '',
  products: [],
  categories: [],
  categoryImageId: null,
  expandedCategoryId: null,
  settings: null,
  storeIcon: '',
  homeHeroImages: [],
  editingId: null,
  images: [],
  posterImage: '',
  colorGalleries: {},
  detailImages: [],
  realImages: [],
  sizeStocks: {},
  colorSizeStocks: {},
  specialSizePrices: [],
  unmatchedReport: null,
  unmatchedReportPage: 1,
  unmatchedReportPageSize: 50,
  inventoryMappingData: null,
  inventoryMappingPage: 1,
  inventoryMappingPageSize: 30,
  inventoryMappingsLoaded: false,
  productPage: 1,
  productPageSize: 30,
  mediaPage: 1,
  mediaPageSize: 36,
  uploadInProgress: false,
  inventoryImportInProgress: false,
  editorSessionOpen: false,
  imageUploadMode: localStorage.getItem('admin-image-upload-mode') === 'original' ? 'original' : 'auto'
}

function syncImageUploadModeControl() {
  const select = $('#imageUploadModeSelect')
  const hint = $('#imageUploadModeHint')
  if (!select || !hint) return
  select.value = state.imageUploadMode
  hint.textContent = state.imageUploadMode === 'original'
    ? '保存原始像素；分类和商品列表仍自动加载缩略图'
    : '按分类图、轮播图、主图或详情图用途自动优化'
}

$('#imageUploadModeSelect')?.addEventListener('change', event => {
  state.imageUploadMode = event.target.value === 'original' ? 'original' : 'auto'
  localStorage.setItem('admin-image-upload-mode', state.imageUploadMode)
  syncImageUploadModeControl()
  toast(state.imageUploadMode === 'original' ? '后续上传将保留原图' : '后续上传将按图片用途自动优化')
})
syncImageUploadModeControl()

const productTableWrap = document.querySelector('#products .table-wrap')
const productHorizontalScroll = document.querySelector('#productHorizontalScroll')
const productHorizontalScrollSpacer = document.querySelector('#productHorizontalScrollSpacer')
let syncingProductHorizontalScroll = false
let productHorizontalScrollFrame = 0

function updateProductHorizontalScroll() {
  if (!productTableWrap || !productHorizontalScroll || !productHorizontalScrollSpacer) return
  const productPanel = document.querySelector('#products')
  const rect = productTableWrap.getBoundingClientRect()
  const hasOverflow = productTableWrap.scrollWidth > productTableWrap.clientWidth + 1
  const tableIsVisible = rect.top < window.innerHeight && rect.bottom > 0
  const shouldShow = productPanel?.classList.contains('is-active') && hasOverflow && tableIsVisible

  productHorizontalScroll.classList.toggle('is-hidden', !shouldShow)
  if (!shouldShow) return

  productHorizontalScroll.style.left = `${Math.max(0, rect.left)}px`
  productHorizontalScroll.style.width = `${Math.max(0, Math.min(window.innerWidth, rect.right) - Math.max(0, rect.left))}px`
  productHorizontalScrollSpacer.style.width = `${productTableWrap.scrollWidth}px`
  if (!syncingProductHorizontalScroll) productHorizontalScroll.scrollLeft = productTableWrap.scrollLeft
}

function scheduleProductHorizontalScrollUpdate() {
  if (productHorizontalScrollFrame) return
  productHorizontalScrollFrame = requestAnimationFrame(() => {
    productHorizontalScrollFrame = 0
    updateProductHorizontalScroll()
  })
}

productTableWrap?.addEventListener('scroll', () => {
  if (syncingProductHorizontalScroll) return
  syncingProductHorizontalScroll = true
  productHorizontalScroll.scrollLeft = productTableWrap.scrollLeft
  syncingProductHorizontalScroll = false
})

productHorizontalScroll?.addEventListener('scroll', () => {
  if (syncingProductHorizontalScroll) return
  syncingProductHorizontalScroll = true
  productTableWrap.scrollLeft = productHorizontalScroll.scrollLeft
  syncingProductHorizontalScroll = false
})

window.addEventListener('scroll', scheduleProductHorizontalScrollUpdate, { passive: true })
window.addEventListener('resize', scheduleProductHorizontalScrollUpdate)
new ResizeObserver(scheduleProductHorizontalScrollUpdate).observe(productTableWrap)
new MutationObserver(scheduleProductHorizontalScrollUpdate).observe(document.querySelector('#productRows'), { childList: true })

async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'include',
    headers: { 'content-type': 'application/json', ...(options.headers || {}) },
    ...options
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(body.error || '请求失败')
    error.status = response.status
    throw error
  }
  return body
}

function requestJsonWithUploadProgress(path, payload, { onProgress, onProcessing } = {}) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('POST', path)
    request.withCredentials = true
    request.setRequestHeader('content-type', 'application/json')
    request.upload.addEventListener('progress', event => {
      if (event.lengthComputable) onProgress?.(event.loaded, event.total)
    })
    request.upload.addEventListener('load', () => onProcessing?.())
    request.addEventListener('load', () => {
      let body = {}
      try { body = request.responseText ? JSON.parse(request.responseText) : {} } catch {}
      if (request.status >= 200 && request.status < 300) {
        resolve(body)
        return
      }
      const error = new Error(body.error || '请求失败')
      error.status = request.status
      reject(error)
    })
    request.addEventListener('error', () => reject(new Error('网络连接失败，请检查网络后重试')))
    request.addEventListener('abort', () => reject(new Error('上传已取消')))
    request.send(JSON.stringify(payload))
  })
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]))
}

function imageUrl(url) {
  return url || '/images/polo-grid.jpg'
}

const imageFileSizeCache = new Map()

function formatImageFileSize(bytes) {
  const size = Number(bytes)
  if (!Number.isFinite(size) || size <= 0) return ''
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(size < 100 * 1024 ? 1 : 0)} KB`
  return `${(size / 1024 / 1024).toFixed(2)} MB`
}

function readImageFileSize(url) {
  const requestUrl = imageUrl(url)
  if (!imageFileSizeCache.has(requestUrl)) {
    imageFileSizeCache.set(requestUrl, fetch(requestUrl, {
      method: 'HEAD',
      cache: 'force-cache',
      credentials: 'same-origin'
    }).then(response => {
      if (!response.ok) return ''
      return formatImageFileSize(response.headers.get('content-length'))
    }).catch(() => ''))
  }
  return imageFileSizeCache.get(requestUrl)
}

function readRenderedImageDimensions(image) {
  if (image.complete) {
    return Promise.resolve(image.naturalWidth && image.naturalHeight
      ? `${image.naturalWidth} × ${image.naturalHeight} px`
      : '')
  }
  return new Promise(resolve => {
    image.addEventListener('load', () => {
      resolve(image.naturalWidth && image.naturalHeight
        ? `${image.naturalWidth} × ${image.naturalHeight} px`
        : '')
    }, { once: true })
    image.addEventListener('error', () => resolve(''), { once: true })
  })
}

function hydrateImageMetadata(container) {
  container?.querySelectorAll('[data-image-metadata]').forEach(async label => {
    const image = label.closest('.image-item, .poster-image-item, .color-gallery-image')?.querySelector('img')
    if (!image) return
    const [dimensions, fileSize] = await Promise.all([
      readRenderedImageDimensions(image),
      readImageFileSize(label.dataset.imageUrl)
    ])
    if (!label.isConnected) return
    const missing = image.complete && !image.naturalWidth
    label.textContent = missing ? '图片文件已丢失，请删除后重新上传' : ([dimensions, fileSize].filter(Boolean).join(' · ') || '图片信息暂不可用')
  })
}

function renderAdminBrand(settings = {}) {
  const storeName = String(settings.storeName || '普润制衣团购仓').trim()
  const storeIcon = settings.storeIcon || '/images/purun-gold-drop-logo.png'
  document.querySelectorAll('[data-admin-store-icon]').forEach(image => {
    image.src = storeIcon
    image.alt = `${storeName}图标`
  })
  document.querySelectorAll('[data-admin-store-name]').forEach(element => {
    element.textContent = storeName
  })
}

async function loadPublicBrand() {
  try {
    const response = await fetch('/api/store-settings')
    const body = await response.json()
    if (response.ok && body.data) renderAdminBrand(body.data)
  } catch {}
}

function formatPrice(value) {
  const [integer, decimal] = Math.max(0, Number(value) || 0).toFixed(2).split('.')
  return { integer: Number(integer).toLocaleString('zh-CN'), decimal }
}

function toast(message) {
  const element = $('#toast')
  element.textContent = message
  element.classList.add('show')
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => element.classList.remove('show'), 2200)
}

function beginOperationProgress(title, detail = '正在准备文件…') {
  clearTimeout(beginOperationProgress.timer)
  const panel = $('#operationProgress')
  panel.className = 'operation-progress'
  $('#operationProgressTitle').textContent = title
  $('#operationProgressState').textContent = '准备中'
  $('#operationProgressPercent').textContent = '0%'
  $('#operationProgressFill').style.width = '0%'
  $('#operationProgressDetail').textContent = detail
}

function updateOperationProgress(percent, detail, stateText = '正在上传') {
  const value = Math.min(100, Math.max(0, Math.round(Number(percent) || 0)))
  const panel = $('#operationProgress')
  panel.classList.remove('is-hidden', 'is-processing', 'is-complete', 'is-error')
  $('#operationProgressState').textContent = stateText
  $('#operationProgressPercent').textContent = `${value}%`
  $('#operationProgressFill').style.width = `${value}%`
  if (detail) $('#operationProgressDetail').textContent = detail
}

function showOperationProcessing(detail) {
  const panel = $('#operationProgress')
  panel.classList.remove('is-hidden', 'is-complete', 'is-error')
  panel.classList.add('is-processing')
  $('#operationProgressState').textContent = '服务器处理中'
  $('#operationProgressPercent').textContent = '处理中'
  if (detail) $('#operationProgressDetail').textContent = detail
}

function completeOperationProgress(detail) {
  const panel = $('#operationProgress')
  panel.classList.remove('is-hidden', 'is-processing', 'is-error')
  panel.classList.add('is-complete')
  $('#operationProgressState').textContent = '已完成'
  $('#operationProgressPercent').textContent = '100%'
  $('#operationProgressFill').style.width = '100%'
  $('#operationProgressDetail').textContent = detail
  clearTimeout(beginOperationProgress.timer)
  beginOperationProgress.timer = setTimeout(() => panel.classList.add('is-hidden'), 2600)
}

function failOperationProgress(detail) {
  const panel = $('#operationProgress')
  panel.classList.remove('is-hidden', 'is-processing', 'is-complete')
  panel.classList.add('is-error')
  $('#operationProgressState').textContent = '操作失败'
  $('#operationProgressPercent').textContent = '!'
  $('#operationProgressDetail').textContent = detail
  clearTimeout(beginOperationProgress.timer)
  beginOperationProgress.timer = setTimeout(() => panel.classList.add('is-hidden'), 5000)
}

function setFileOperationsBusy(busy) {
  document.body.classList.toggle('upload-busy', busy)
  document.querySelectorAll('input[type="file"]').forEach(input => { input.disabled = busy })
}

function showImportMessage(message, type, report = null, mappingReview = null) {
  const element = $('#inventoryImportMessage')
  element.className = `inventory-import-message ${type}`
  element.replaceChildren(document.createTextNode(message))
  if (report?.url) {
    const link = document.createElement('a')
    link.className = 'inventory-report-link'
    link.href = report.url
    link.download = report.fileName || '未匹配产品.xlsx'
    link.textContent = `下载未匹配产品表（${report.count || 0} 条）`
    element.append(' ', link)
    requestAnimationFrame(() => link.click())
  }
  if (Number(mappingReview?.pendingSourceCount) > 0) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'inventory-report-link'
    button.textContent = `立即处理 ${Number(mappingReview.pendingSourceCount).toLocaleString('zh-CN')} 个新增待对应名称`
    button.addEventListener('click', async () => {
      $('#inventoryMappingStatus').value = 'unmapped'
      location.hash = '#inventory-mappings'
      await loadInventoryMappings({ scroll: true })
    })
    element.append(' ', button)
  }
}

async function downloadLatestUnmatchedReport() {
  const response = await fetch('/api/admin/inventory/reports/latest', { credentials: 'include' })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error || '未匹配表格下载失败')
  }
  const disposition = response.headers.get('content-disposition') || ''
  const encodedName = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1]
  const fileName = encodedName ? decodeURIComponent(encodedName) : '未匹配产品.xlsx'
  const objectUrl = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(objectUrl)
}

function closeUnmatchedReport() {
  $('#unmatchedReportModal').classList.add('is-hidden')
  $('#unmatchedReportBackdrop').classList.add('is-hidden')
}

function renderPaginationSelector(selectId, totalId, currentPage, totalPages) {
  const select = $(selectId)
  if (!select) return
  select.innerHTML = Array.from(
    { length: totalPages },
    (_, index) => `<option value="${index + 1}"${index + 1 === currentPage ? ' selected' : ''}>${index + 1}</option>`
  ).join('')
  const total = $(totalId)
  if (total) total.textContent = totalPages
}

function renderUnmatchedReport() {
  const report = state.unmatchedReport
  if (!report) return
  const query = $('#unmatchedReportSearch').value.trim().toLowerCase()
  const reason = $('#unmatchedReportReason').value
  const filtered = report.rows.filter(row => {
    if (reason !== 'all' && row.reason !== reason) return false
    if (!query) return true
    return [row.rowNumber, row.location, row.code, row.name, row.color, row.size, row.internalCode, row.reason, row.candidateCode, row.candidateName, row.productColors, row.productSizes]
      .some(value => String(value ?? '').toLowerCase().includes(query))
  })
  const totalPages = Math.max(1, Math.ceil(filtered.length / state.unmatchedReportPageSize))
  state.unmatchedReportPage = Math.min(Math.max(1, state.unmatchedReportPage), totalPages)
  const start = (state.unmatchedReportPage - 1) * state.unmatchedReportPageSize
  const visible = filtered.slice(start, start + state.unmatchedReportPageSize)
  $('#unmatchedReportRows').innerHTML = visible.map(row => `
    <tr>
      <td><strong>${escapeHtml(row.rowNumber || '—')}</strong><small>${escapeHtml(row.sourceType || '')}</small></td>
      <td><div class="unmatched-source-product"><strong>${escapeHtml(row.name || row.code || '—')}</strong><small>${row.code ? `款号：${escapeHtml(row.code)}` : ''}${row.internalCode ? `${row.code ? ' · ' : ''}内部编码：${escapeHtml(row.internalCode)}` : ''}${row.location ? ` · 货位：${escapeHtml(row.location)}` : ''}</small></div></td>
      <td>${escapeHtml(row.color || '—')}</td>
      <td>${escapeHtml(row.size || '—')}</td>
      <td><strong class="unmatched-quantity">${Number(row.quantity || 0).toLocaleString('zh-CN')}</strong></td>
      <td><span class="unmatched-reason">${escapeHtml(row.reason || '未说明')}</span></td>
      <td><div class="unmatched-candidate"><strong>${escapeHtml(row.candidateName || '无唯一候选')}</strong><small>${row.candidateCode ? `款号：${escapeHtml(row.candidateCode)}` : ''}</small></div></td>
      <td><div class="unmatched-existing"><strong>${escapeHtml(row.productColors || '—')}</strong><small>${row.productSizes ? `尺码：${escapeHtml(row.productSizes)}` : '—'}</small></div></td>
    </tr>
  `).join('')
  $('#unmatchedReportCount').textContent = `${filtered.length.toLocaleString('zh-CN')} 条明细`
  renderPaginationSelector('#unmatchedReportPageSelect', '#unmatchedReportTotalPages', state.unmatchedReportPage, totalPages)
  $('#unmatchedReportPrevious').disabled = state.unmatchedReportPage <= 1
  $('#unmatchedReportNext').disabled = state.unmatchedReportPage >= totalPages
  $('#unmatchedReportEmpty').classList.toggle('is-hidden', filtered.length > 0)
}

async function openUnmatchedReport(button) {
  button.disabled = true
  try {
    const result = await api('/api/admin/inventory/reports/latest/details')
    state.unmatchedReport = result.data
    state.unmatchedReportPage = 1
    $('#unmatchedReportSearch').value = ''
    const reasons = [...new Set(result.data.rows.map(row => row.reason).filter(Boolean))].sort((left, right) => left.localeCompare(right, 'zh-CN'))
    $('#unmatchedReportReason').innerHTML = `<option value="all">全部未匹配原因</option>${reasons.map(reason => `<option value="${escapeHtml(reason)}">${escapeHtml(reason)}</option>`).join('')}`
    $('#unmatchedReportMeta').textContent = `${result.data.sourceFileName || '最近一次库存表'} · ${result.data.generatedAt || '生成时间未知'} · 共 ${Number(result.data.total || 0).toLocaleString('zh-CN')} 条`
    $('#unmatchedReportModal').classList.remove('is-hidden')
    $('#unmatchedReportBackdrop').classList.remove('is-hidden')
    renderUnmatchedReport()
  } catch (error) {
    toast(error.message)
  } finally {
    button.disabled = false
  }
}

function inventorySourceToken(sourceName, sourceInternalCode) {
  return encodeURIComponent(JSON.stringify([sourceName || '', sourceInternalCode || '']))
}

function productOptionLabel(product) {
  return `${product.code} ｜ ${product.name}`
}

function findInventoryMappingProduct(value) {
  const products = state.inventoryMappingData?.products || []
  const keyword = String(value || '').trim().toLowerCase()
  if (!keyword) return null
  const exactLabel = products.find(product => productOptionLabel(product).toLowerCase() === keyword)
  if (exactLabel) return exactLabel
  const exactCode = products.find(product => String(product.code).trim().toLowerCase() === keyword)
  if (exactCode) return exactCode
  const exactNames = products.filter(product => String(product.name).trim().toLowerCase() === keyword)
  return exactNames.length === 1 ? exactNames[0] : null
}

let inventoryProductSearchInput = null

function inventorySearchKey(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[|｜·•,，。:：;；'"“”‘’()（）【】[\]{}<>《》/\\_—–\-\s]+/gu, '')
}

function inventoryProductSearchResults(value, limit = 20) {
  const products = state.inventoryMappingData?.products || []
  const rawQuery = String(value || '').normalize('NFKC').trim().toLowerCase()
  const query = inventorySearchKey(rawQuery)
  if (!query) return []
  const queryParts = rawQuery.match(/[a-z]+|\d+|[\u3400-\u9fff]+/giu)?.map(inventorySearchKey).filter(Boolean) || [query]
  return products.map(product => {
    const code = inventorySearchKey(product.code)
    const name = inventorySearchKey(product.name)
    const category = inventorySearchKey(product.category)
    const colors = inventorySearchKey((product.colors || []).join(' '))
    const combined = `${code}${name}${category}${colors}`
    if (!combined.includes(query) && !queryParts.every(part => combined.includes(part))) return null
    let score = 0
    if (code === query) score += 1200
    else if (code.startsWith(query)) score += 1000
    else if (code.includes(query)) score += 850
    if (name === query) score += 1100
    else if (name.startsWith(query)) score += 760
    else if (name.includes(query)) score += 620
    if (category.includes(query)) score += 160
    if (colors.includes(query)) score += 80
    if (queryParts.length > 1 && queryParts.every(part => combined.includes(part))) score += 500
    return { product, score }
  }).filter(Boolean).sort((left, right) =>
    right.score - left.score ||
    String(left.product.code).localeCompare(String(right.product.code), 'zh-CN', { numeric: true })
  ).slice(0, limit).map(item => item.product)
}

function hideInventoryProductSearchPopup() {
  inventoryProductSearchInput = null
  $('#inventoryProductSearchPopup').classList.add('is-hidden')
  $('#inventoryProductSearchPopup').innerHTML = ''
}

function renderInventoryProductSearchPopup(input) {
  inventoryProductSearchInput = input
  const popup = $('#inventoryProductSearchPopup')
  const results = inventoryProductSearchResults(input.value)
  popup.innerHTML = results.length
    ? results.map(product => `
        <button type="button" data-inventory-search-product-id="${product.id}">
          <strong>${escapeHtml(product.code)}</strong>
          <span>${escapeHtml(product.name)}</span>
          <small>${escapeHtml(product.category || '未分类')}${(product.colors || []).length ? ` · ${escapeHtml(product.colors.join('、'))}` : ''}</small>
        </button>
      `).join('')
    : `<div class="inventory-product-search-empty">${input.value.trim() ? '没有找到匹配商品，请换一段款号或名称' : '请输入任意一段款号或商品名称'}</div>`
  const rect = input.getBoundingClientRect()
  const width = Math.min(Math.max(rect.width, 390), window.innerWidth - 24)
  popup.style.left = `${Math.max(12, Math.min(rect.left, window.innerWidth - width - 12))}px`
  popup.style.top = `${Math.min(rect.bottom + 5, window.innerHeight - 180)}px`
  popup.style.width = `${width}px`
  popup.classList.remove('is-hidden')
}

function inventoryColorOptions(product, selectedColor = '') {
  if (!product) return '<option value="">请先选择数据库商品</option>'
  const colors = product.colors || []
  if (!colors.length) return '<option value="">该商品未设置颜色</option>'
  return `<option value="">请选择对应颜色</option>${colors.map(color =>
    `<option value="${escapeHtml(color)}" ${color === selectedColor ? 'selected' : ''}>${escapeHtml(color)}</option>`
  ).join('')}`
}

function inventoryMappingFilteredSources() {
  const sources = state.inventoryMappingData?.sources || []
  const query = $('#inventoryMappingSearch').value.trim().toLowerCase()
  const status = $('#inventoryMappingStatus').value
  const reason = $('#inventoryMappingReason').value
  return sources.filter(source => {
    const manualMappings = source.mappings?.length ? source.mappings : source.mapping ? [source.mapping] : []
    const manuallyMatched = manualMappings.length > 0
    const automaticallyMatched = !manuallyMatched && Boolean((source.matches || []).length)
    const matched = manuallyMatched || automaticallyMatched
    if (status === 'mapped' && !matched) return false
    if (status === 'unmapped' && matched) return false
    if (status === 'manual' && !manuallyMatched) return false
    if (status === 'automatic' && !automaticallyMatched) return false
    if (reason !== 'all' && !(source.reasons || []).includes(reason)) return false
    if (!query) return true
    return [
      source.sourceName,
      source.sourceInternalCode,
      ...(source.reasons || []),
      source.candidateCode,
      source.candidateName,
      ...manualMappings.flatMap(mapping => [mapping.productCode, mapping.productName]),
      ...(source.matches || []).flatMap(match => [match.productCode, match.productName])
    ].some(value => String(value ?? '').toLowerCase().includes(query))
  }).sort((left, right) => {
    const leftMatched = Boolean(left.mapping || (left.matches || []).length)
    const rightMatched = Boolean(right.mapping || (right.matches || []).length)
    if (leftMatched !== rightMatched) return leftMatched ? -1 : 1
    return left.sourceName.localeCompare(right.sourceName, 'zh-CN')
  })
}

function renderInventoryMappings() {
  const data = state.inventoryMappingData
  if (!data) return
  hideInventoryProductSearchPopup()
  const filtered = inventoryMappingFilteredSources()
  const totalPages = Math.max(1, Math.ceil(filtered.length / state.inventoryMappingPageSize))
  state.inventoryMappingPage = Math.min(Math.max(1, state.inventoryMappingPage), totalPages)
  const start = (state.inventoryMappingPage - 1) * state.inventoryMappingPageSize
  const visible = filtered.slice(start, start + state.inventoryMappingPageSize)
  $('#inventoryMappingRows').innerHTML = visible.map(source => {
    const token = inventorySourceToken(source.sourceName, source.sourceInternalCode)
    const mappings = source.mappings?.length ? source.mappings : source.mapping ? [source.mapping] : []
    const automaticMatches = source.matches || []
    const automaticProduct = !mappings.length && automaticMatches.length === 1
      ? data.products.find(product => product.id === automaticMatches[0].productId)
      : null
    const slots = [0, 1].map(index => {
      const mapping = mappings[index] || null
      const product = mapping
        ? data.products.find(item => item.id === mapping.productId)
        : index === 0 ? automaticProduct : null
      return {
        mapping,
        product,
        selectedColor: mapping?.targetColor || (index === 0 && automaticMatches.length === 1 ? automaticMatches[0].color : ''),
        currentValue: product ? productOptionLabel(product) : ''
      }
    })
    const reasonText = (source.reasons || []).join('；') || (
      source.fromLatestImport
        ? `本次已成功写入 ${automaticMatches.reduce((sum, match) => sum + Number(match.matchedRows || 0), 0)} 行`
        : source.fromLatestReport ? '未说明原因' : '历史人工对应，不在最近一次库存表中'
    )
    const currentMappingHtml = mappings.length
      ? `<div class="inventory-mapped-product"><span>人工对应 ${mappings.length} 个商品</span>${mappings.map((mapping, index) => `<div class="inventory-mapped-product-item"><strong>${index + 1}. ${escapeHtml(mapping.productName)}</strong><small>款号：${escapeHtml(mapping.productCode)}${mapping.targetColor ? ` · 颜色：${escapeHtml(mapping.targetColor)}` : ''}</small></div>`).join('')}<small>后续导入会同时更新以上商品</small></div>`
      : automaticMatches.length
        ? `<div class="inventory-mapped-product automatic"><span>自动匹配</span>${automaticMatches.map(match => `<strong>${escapeHtml(match.productName)}</strong><small>款号：${escapeHtml(match.productCode)} · ${Number(match.matchedRows || 0)} 行已写入${match.color ? ` · ${escapeHtml(match.color)}` : ''}</small>`).join('')}</div>`
        : `<div class="inventory-unmapped-state"><span>待人工选择</span>${source.candidateName ? `<small>系统候选：${escapeHtml(source.candidateCode)} ｜ ${escapeHtml(source.candidateName)}</small>` : ''}</div>`
    return `
      <tr data-inventory-source="${escapeHtml(token)}">
        <td>
          <div class="inventory-source-name">
            <strong>${escapeHtml(source.sourceName)}</strong>
            <small>${source.sourceInternalCode ? `内部编码：${escapeHtml(source.sourceInternalCode)}` : '无内部编码'}</small>
          </div>
        </td>
        <td>
          <div class="inventory-source-detail">
            <strong>${Number(source.rowCount || 0).toLocaleString('zh-CN')} 行 · 数量 ${Number(source.totalQuantity || 0).toLocaleString('zh-CN')}</strong>
            <small>${escapeHtml(reasonText)}</small>
            ${(source.sizes || []).length ? `<em>来源尺码：${escapeHtml(source.sizes.slice(0, 12).join('、'))}${source.sizes.length > 12 ? '…' : ''}</em>` : ''}
          </div>
        </td>
        <td>
          ${currentMappingHtml}
        </td>
        <td>
          <div class="inventory-product-search-list">
            ${slots.map((slot, index) => `<label class="inventory-product-search" data-mapping-slot="${index}">
              <span>对应商品 ${index + 1}${index === 1 ? '（可选）' : ''}</span>
              <input type="search" value="${escapeHtml(slot.currentValue)}" placeholder="输入任意一段款号或商品名称" autocomplete="off" />
              <small>${index === 0 ? `可搜索全部 ${data.products.length.toLocaleString('zh-CN')} 个数据库商品` : '不需要第二个商品时留空'}</small>
            </label>`).join('')}
          </div>
        </td>
        <td>
          <div class="inventory-color-select-list">
            ${slots.map((slot, index) => `<label class="inventory-color-select" data-mapping-slot="${index}">
              <span>商品 ${index + 1} 颜色</span>
              <select>${inventoryColorOptions(slot.product, slot.selectedColor)}</select>
              <small>${index === 0 ? '每个 Excel 颜色独立对应' : '与第二个商品分别选择'}</small>
            </label>`).join('')}
          </div>
        </td>
        <td>
          <div class="inventory-mapping-actions">
            <button type="button" class="primary-button" data-mapping-action="save">${mappings.length ? '更新人工对应' : automaticMatches.length ? '改为人工对应' : '保存对应'}</button>
            ${mappings.length ? '<button type="button" class="secondary-button danger" data-mapping-action="delete">删除对应</button>' : ''}
          </div>
        </td>
      </tr>
    `
  }).join('')
  const mappedCount = data.sources.filter(source => (source.mappings || []).length || source.mapping || (source.matches || []).length).length
  const pendingCount = data.sources.filter(source => !(source.mappings || []).length && !source.mapping && !(source.matches || []).length).length
  $('#inventoryMappingSourceCount').textContent = data.sources.filter(source => source.fromLatestReport || source.fromLatestImport).length.toLocaleString('zh-CN')
  $('#inventoryMappingPendingCount').textContent = pendingCount.toLocaleString('zh-CN')
  $('#inventoryMappingSavedCount').textContent = mappedCount.toLocaleString('zh-CN')
  $('#inventoryMappingProductCount').textContent = data.products.length.toLocaleString('zh-CN')
  $('#inventoryMappingVisibleCount').textContent = `${filtered.length.toLocaleString('zh-CN')} 项`
  renderPaginationSelector('#inventoryMappingPageSelect', '#inventoryMappingTotalPages', state.inventoryMappingPage, totalPages)
  $('#inventoryMappingPrevious').disabled = state.inventoryMappingPage <= 1
  $('#inventoryMappingNext').disabled = state.inventoryMappingPage >= totalPages
  $('#inventoryMappingEmpty').classList.toggle('is-hidden', visible.length > 0)
}

// 抖店同步 page: the server keeps its own logged-in 抖店 browser; this page shows its state, the login QR code
// while a login is waiting, and recent syncs. It polls while a login or sync is running.
let douyinPollTimer = null
let douyinStatus = null // the last status shown, for the 换一张二维码 buttons
const douyinTime = value => value ? new Date(value).toLocaleString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' }) : '—'
// 抖店's code is good for about a minute and the server swaps in a new one by itself: say how long this one lasts,
// and warn near the end (scanning a code that just expired only gets 抖店 App's "二维码已过期").
function showDouyinQrTimer(element, login, waiting) {
  const left = waiting && login?.qr && login.status === 'waiting' ? login.qrLeft : null
  element.classList.toggle('is-hidden', !Number.isFinite(left))
  if (!Number.isFinite(left)) return
  element.textContent = left > 10 ? `这张二维码还能扫 ${left} 秒，过期后会自动换新的，不用刷新网页。`
    : '这张二维码马上过期，请等新二维码出来再扫（几秒内自动换）。'
  element.classList.toggle('is-warning', left <= 10)
}
// While the QR login waits: a new code at once (the server reloads 抖店's login page). After it ended: a new login.
async function refreshDouyinQr() {
  if (douyinStatus?.running === 'login') return douyinLoginAct({ action: 'refresh' })
  if (douyinDailyOpen) return openDouyinDaily()
  try {
    renderDouyinSync((await api('/api/admin/douyin/login', { method: 'POST', body: '{}' })).data)
  } catch (error) {
    toast(error.message)
    loadDouyinSync()
  }
}

async function loadDouyinSync() {
  clearTimeout(douyinPollTimer)
  try {
    renderDouyinSync((await api('/api/admin/douyin/status')).data)
  } catch (error) {
    $('#douyinLastResult').textContent = error.message
  }
}

function renderDouyinSync(data) {
  douyinStatus = data
  document.querySelectorAll('[data-douyin-shop]').forEach(element => { element.textContent = data.shopName })
  const loginWaiting = ['starting', 'waiting', 'scanned', 'verify', 'other', 'entering'].includes(data.login?.status) && data.running === 'login'
  $('#douyinLoginState').textContent = data.running === 'login' ? '正在扫码登录'
    : data.loggedIn === true ? `已登录（${douyinTime(data.loginCheckedAt)} 确认）`
      : data.loggedIn === false ? '登录已失效，请重新扫码' : '还没登录'
  $('#douyinLoginState').classList.toggle('is-warning', data.loggedIn !== true)
  const last = data.lastRun
  $('#douyinLastRun').textContent = data.running === 'sync' ? `正在同步（${douyinTime(data.runningSince)} 开始）`
    : data.scheduled ? `即将同步（${data.scheduled}）` : last ? `${douyinTime(last.finishedAt || last.at)} · ${last.reason}` : '还没同步过'
  $('#douyinLastResult').textContent = data.available === false ? data.message : last ? `${last.status === 'ok' ? '成功' : '失败'}：${last.message}` : '—'
  if (data.lastSuccessAt) $('#douyinLastResult').textContent += `（最近成功：${douyinTime(data.lastSuccessAt)} 北京时间）`
  $('#douyinLastResult').classList.toggle('is-warning', last?.status === 'error')

  const box = $('#douyinLoginBox')
  const showBox = Boolean(data.login) && data.login.status !== 'done' && (loginWaiting || Date.now() - data.login.at < 10 * 60e3)
  box.classList.toggle('is-hidden', !showBox)
  if (showBox) {
    $('#douyinLoginQr').classList.toggle('is-hidden', !data.login.qr)
    if (data.login.qr) $('#douyinLoginQr').src = data.login.qr
    $('#douyinLoginQr').classList.toggle('is-page-shot', ['verify', 'other'].includes(data.login.status))
    $('#douyinLoginTitle').textContent = { scanned: '已扫码', verify: '抖店要做安全验证', other: '抖店还要再确认一步', entering: '正在登录抖店…' }[data.login.status] || (loginWaiting ? '用抖店 App 扫码' : '扫码登录没有完成')
    $('#douyinLoginHint').textContent = data.login.message
    showDouyinQrTimer($('#douyinLoginTimer'), data.login, loginWaiting)
    const ended = !data.running && ['expired', 'error'].includes(data.login.status)
    $('#douyinLoginRefresh').classList.toggle('is-hidden', !((loginWaiting && data.login.status === 'waiting') || ended))
    $('#douyinLoginRefresh').textContent = ended ? '重新获取二维码' : '换一张二维码'
  }
  $('#douyinLoginBox .douyin-verify').classList.toggle('is-hidden', !(loginWaiting && data.login.status === 'verify'))
  $('#douyinLoginButton').disabled = Boolean(data.running)
  const syncBlocked = data.available === false ? '抖店同步服务暂不可用'
    : data.running === 'sync' || data.scheduled ? '正在同步'
      : data.running === 'login' ? '正在扫码登录，登录完成后才能同步'
        : data.loggedIn !== true ? '请先扫码登录抖店' : ''
  $('#douyinSyncButton').disabled = Boolean(syncBlocked)
  $('#douyinSyncButton').textContent = syncBlocked === '正在同步' ? '正在同步…' : '立即同步'
  $('#douyinSyncButton').title = syncBlocked
  $('#douyinSyncHistory').innerHTML = data.history.length
    ? data.history.map(run => `<li class="${run.status === 'ok' ? '' : 'is-warning'}"><time>${escapeHtml(douyinTime(run.finishedAt || run.at))}</time><span>${escapeHtml(run.reason)}</span><p>${escapeHtml(run.message)}${(run.unmatchedSample || []).length ? `<small>${run.unmatchedSample.map(escapeHtml).join('<br>')}</small>` : ''}</p></li>`).join('')
    : '<li class="is-empty">还没有同步记录</li>'
  if (douyinDailyOpen) renderDouyinDaily(data)
  if ((data.running || data.scheduled) && (activeAdminPage === 'douyin-sync' || douyinDailyOpen)) douyinPollTimer = setTimeout(loadDouyinSync, data.running === 'login' ? 2000 : 5000)
}

// Only ask for QR login when the saved session is missing or expired; login does not start a sync.
let douyinDailyOpen = false
let douyinDailyBaseline // the last sync already listed when the window opened (undefined until the first status)
const douyinToday = () => new Date().toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai' })
const douyinDailyStore = { get: () => { try { return localStorage.getItem('douyinDailyDismissed') } catch { return null } }, set: value => { try { localStorage.setItem('douyinDailyDismissed', value) } catch {} } }

async function maybeOpenDouyinDaily() {
  if (state.currentUser?.role !== 'owner' || douyinDailyStore.get() === douyinToday()) return
  try {
    const { data } = await api('/api/admin/douyin/status')
    if (data.available === false || data.loggedIn === true || data.running === 'sync') return
    openDouyinDaily()
  } catch {}
}

async function openDouyinDaily() {
  douyinDailyOpen = true
  douyinDailyBaseline = undefined
  $('#douyinDailyModal').classList.remove('is-hidden')
  $('#douyinDailyBackdrop').classList.remove('is-hidden')
  $('#douyinDailyQr').classList.add('is-hidden')
  $('#douyinDailyRetry').classList.add('is-hidden')
  $('#douyinDailyState').textContent = '正在打开抖店登录…'
  try {
    renderDouyinSync((await api('/api/admin/douyin/login', { method: 'POST', body: '{}' })).data)
  } catch (error) {
    $('#douyinDailyState').textContent = error.message
    loadDouyinSync()
  }
}

function closeDouyinDaily() {
  douyinDailyOpen = false
  $('#douyinDailyModal').classList.add('is-hidden')
  $('#douyinDailyBackdrop').classList.add('is-hidden')
}

function renderDouyinDaily(data) {
  const login = data.login || {}
  const waiting = data.running === 'login' && ['starting', 'waiting', 'scanned', 'verify', 'other', 'entering'].includes(login.status)
  const finished = !data.running && !data.scheduled
  const last = data.lastRun
  if (douyinDailyBaseline === undefined) douyinDailyBaseline = last?.at || null
  const lastIsNew = Boolean(last) && last.at !== douyinDailyBaseline
  let title, hint = '', retry = false
  if (waiting) {
    title = { scanned: '已扫码，请在手机上确认登录', starting: '正在打开抖店登录…', verify: '抖店要做安全验证', other: '抖店还要再确认一步', entering: '正在登录抖店…' }[login.status] || (login.qr ? '请用抖店 App 扫码' : '正在换新二维码…')
    hint = login.status === 'waiting' && login.qr ? `用抖店 App 首页右上角的扫一扫扫这个二维码，再在手机上确认登录「${data.shopName}」。登录后每天北京时间 21:00 同步一次库存。` : login.message
  } else if (login.status === 'done' && data.loggedIn === true) {
    title = '抖店登录成功'
    hint = '库存将在每天北京时间 21:00 同步一次。'
  } else if (data.running === 'sync' || data.scheduled) {
    title = '已登录抖店，正在同步库存…'
    hint = '大约需要 3–5 分钟，可以关掉这个窗口，同步会在服务器上继续。'
  } else if (finished && lastIsNew && last.status === 'ok') {
    title = '今天的抖店库存已同步'
    hint = last.message
  } else if (finished && lastIsNew) {
    title = '同步没有完成'
    hint = last.message
    retry = true
  } else if (['expired', 'error'].includes(login.status)) {
    title = '扫码登录没有完成'
    hint = login.message
    retry = true
  } else {
    title = '正在打开抖店登录…'
  }
  $('#douyinDailyState').textContent = title
  $('#douyinDailyHint').textContent = hint
  $('#douyinDailyQr').classList.toggle('is-hidden', !(waiting && login.qr && login.status !== 'scanned'))
  $('#douyinDailyQr').classList.toggle('is-page-shot', ['verify', 'other'].includes(login.status))
  $('#douyinDailyModal .douyin-verify').classList.toggle('is-hidden', !(waiting && login.status === 'verify'))
  if (waiting && login.qr) $('#douyinDailyQr').src = login.qr
  showDouyinQrTimer($('#douyinDailyTimer'), login, waiting)
  const newCode = waiting && login.status === 'waiting'
  $('#douyinDailyRetry').classList.toggle('is-hidden', !(retry || newCode))
  $('#douyinDailyRetry').textContent = newCode ? '换一张二维码' : '重新扫码'
}

async function loadInventoryMappings({ scroll = false } = {}) {
  const button = $('#inventoryMappingRefresh')
  button.disabled = true
  button.textContent = '正在读取…'
  try {
    const result = await api('/api/admin/inventory/mappings')
    state.inventoryMappingData = result.data
    state.inventoryMappingsLoaded = true
    state.inventoryMappingPage = 1
    const reasons = [...new Set((result.data.sources || []).flatMap(source => source.reasons || []))].sort((left, right) => left.localeCompare(right, 'zh-CN'))
    $('#inventoryMappingReason').innerHTML = `<option value="all">全部未匹配原因</option>${reasons.map(reason => `<option value="${escapeHtml(reason)}">${escapeHtml(reason)}</option>`).join('')}`
    const report = result.data.report
    $('#inventoryMappingReportMeta').textContent = report
      ? `最近来源：${report.sourceFileName || report.fileName} · ${report.generatedAt || '时间未知'} · ${Number(report.totalRows || 0).toLocaleString('zh-CN')} 条未写入明细`
      : '当前没有未匹配库存表；已保存的历史对应仍会继续生效。'
    $('#inventoryMappingDownload').disabled = !Number(report?.totalRows)
    renderInventoryMappings()
    if (scroll) $('#inventory-mappings').scrollIntoView({ behavior: 'smooth', block: 'start' })
  } catch (error) {
    toast(error.message)
  } finally {
    button.disabled = false
    button.textContent = '刷新最新明细'
  }
}

function stockLevel(quantity) {
  const value = Math.max(0, Math.trunc(Number(quantity) || 0))
  if (value === 0) return { className: 'out', label: '缺货' }
  if (value <= 5) return { className: 'low', label: '低库存' }
  return { className: 'normal', label: '正常' }
}

function orderedSizeStocks(product) {
  const sizeStocks = product.sizeStocks || {}
  const sizes = [...new Set([...(product.sizes || []), ...Object.keys(sizeStocks)])]
  return sizes.map(size => ({ size, quantity: Math.max(0, Math.trunc(Number(sizeStocks[size]) || 0)) }))
}

function orderedColorSizeStocks(product) {
  const colors = product.colors || []
  const sizes = product.sizes || []
  const matrix = product.colorSizeStocks || {}
  return colors.map(color => ({
    color,
    sizes: sizes.map(size => ({ size, quantity: Math.max(0, Math.trunc(Number(matrix[color]?.[size]) || 0)) }))
  }))
}

function productCategoryNames(product) {
  return Array.isArray(product?.categories) && product.categories.length
    ? product.categories
    : (product?.category ? [product.category] : [])
}

function renderHomepageOverview(products) {
  const published = products.filter(product => product.status === 'published')
  const categories = state.categories.map(category => {
    const categoryProducts = published.filter(product => productCategoryNames(product).includes(category.name))
    return {
      ...category,
      products: categoryProducts,
      count: categoryProducts.length,
      stock: categoryProducts.reduce((total, product) => total + (Number(product.stock) || 0), 0)
    }
  })

  $('#popularCategoryCount').textContent = `${categories.length} 个`
  $('#popularCategoryList').innerHTML = categories.length
    ? categories.map(category => `
      <div class="popular-category-item">
        <div class="popular-category-cover" style="background-color:${escapeHtml(category.tone)}22;color:${escapeHtml(category.tone)};">${category.image ? `<img src="${escapeHtml(category.image)}" alt="" loading="lazy" decoding="async" />` : `<span>${escapeHtml(category.icon || category.name.slice(0, 2))}</span>`}</div>
        <div class="popular-category-summary"><div><strong>${escapeHtml(category.name)}</strong><small>${category.count} 款商品 · 库存 ${category.stock}</small></div><button type="button" data-filter-category="${escapeHtml(category.name)}">管理商品</button></div>
      </div>
    `).join('')
    : '<div class="homepage-content-empty">暂无可展示分类</div>'
}

const adminPageNames = new Set(['products', 'issues', 'inventory-mappings', 'douyin-sync', 'homepage', 'categories', 'media', 'settings', 'accounts'])
const ownerOnlyPages = new Set(['douyin-sync', 'accounts'])
const adminPageLabels = {
  products: '商品管理',
  issues: '待处理问题',
  'inventory-mappings': '库存对应',
  'douyin-sync': '抖店同步',
  homepage: '首页展示',
  categories: '分类管理',
  media: '素材中心',
  settings: '店铺设置',
  accounts: '账号管理'
}
const adminPageIcons = {
  products: '▦',
  issues: '!',
  'inventory-mappings': '⇄',
  'douyin-sync': '⇅',
  homepage: '⌂',
  categories: '▤',
  media: '▧',
  settings: '⚙',
  accounts: '♙'
}
let openAdminPages = ['products']
let operationPagesRestored = false
let activeAdminPage = 'products'
const renderedAdminPages = new Set()
const adminPageScrollPositions = new Map()

function saveOpenAdminPages() {
  try { sessionStorage.setItem('purunAdminOpenPages', JSON.stringify(openAdminPages)) } catch {}
}

function restoreOpenAdminPages() {
  if (operationPagesRestored) return
  operationPagesRestored = true
  try {
    const saved = JSON.parse(sessionStorage.getItem('purunAdminOpenPages') || '[]')
    if (Array.isArray(saved)) {
      openAdminPages = [...new Set(saved)].filter(page =>
        adminPageNames.has(page) && (page !== 'accounts' || state.currentUser?.role === 'owner')
      )
    }
  } catch {}
  if (!openAdminPages.length) openAdminPages = ['products']
}

function renderOperationPageTabs(activePage) {
  openAdminPages = openAdminPages.filter(page =>
    adminPageNames.has(page) && (page !== 'accounts' || state.currentUser?.role === 'owner')
  )
  if (!openAdminPages.includes(activePage)) openAdminPages.push(activePage)
  saveOpenAdminPages()
  $('#operationPageTabs').innerHTML = openAdminPages.map(page => `
    <div class="operation-page-tab ${page === activePage ? 'active' : ''}" role="presentation">
      <button class="operation-page-tab-select" type="button" role="tab" aria-selected="${page === activePage}" data-operation-tab="${page}" title="打开${escapeHtml(adminPageLabels[page])}">
        <span aria-hidden="true">${adminPageIcons[page]}</span>
        <strong>${escapeHtml(adminPageLabels[page])}</strong>
      </button>
      <button class="operation-page-tab-close" type="button" data-close-operation-tab="${page}" aria-label="关闭${escapeHtml(adminPageLabels[page])}" title="关闭">×</button>
    </div>
  `).join('')
  const activeTab = $('#operationPageTabs').querySelector('.operation-page-tab.active')
  activeTab?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

function closeOperationPageTab(pageName) {
  const index = openAdminPages.indexOf(pageName)
  if (index < 0) return
  const activePage = adminPageFromHash()
  openAdminPages.splice(index, 1)
  if (!openAdminPages.length) openAdminPages.push('products')
  saveOpenAdminPages()
  if (pageName === activePage) {
    const nextPage = openAdminPages[Math.min(index, openAdminPages.length - 1)] || 'products'
    if (location.hash === `#${nextPage}`) showAdminPage(nextPage)
    else location.hash = `#${nextPage}`
    return
  }
  renderOperationPageTabs(activePage)
}

function adminPageFromHash() {
  const name = decodeURIComponent(location.hash.replace(/^#/, ''))
  if (ownerOnlyPages.has(name) && state.currentUser?.role !== 'owner') return 'products'
  return adminPageNames.has(name) ? name : 'products'
}

function showAdminPage(name = adminPageFromHash(), { scrollTop = false, renderPage = false } = {}) {
  const requestedPage = adminPageNames.has(name) ? name : 'products'
  const pageName = ownerOnlyPages.has(requestedPage) && state.currentUser?.role !== 'owner'
    ? 'products'
    : requestedPage
  if (activeAdminPage !== pageName) adminPageScrollPositions.set(activeAdminPage, window.scrollY)
  activeAdminPage = pageName
  document.querySelectorAll('[data-admin-page]').forEach(element => {
    element.classList.toggle('is-active', element.dataset.adminPage === pageName)
  })
  document.querySelectorAll('.nav-item').forEach(link => {
    link.classList.toggle('active', link.getAttribute('href') === `#${pageName}`)
  })
  renderOperationPageTabs(pageName)
  document.title = `${state.settings?.storeName || '普润制衣团购仓'}，${adminPageLabels[pageName] || '商品管理'}`
  renderIssueIndicators()
  if (pageName === 'issues') {
    renderIssues()
    loadIssues()
  }
  if (pageName === 'inventory-mappings' && !state.inventoryMappingsLoaded) loadInventoryMappings()
  if (pageName === 'douyin-sync') loadDouyinSync()
  const shouldRenderPage = renderPage || !renderedAdminPages.has(pageName)
  if (shouldRenderPage && pageName === 'products') renderProductTable()
  if (shouldRenderPage && pageName === 'homepage') renderHomepageOverview(state.products)
  if (shouldRenderPage && pageName === 'categories') renderCategoryManagement()
  if (shouldRenderPage && pageName === 'media') renderMediaProducts()
  if (shouldRenderPage && pageName === 'accounts' && state.currentUser?.role === 'owner') loadAdminUsers()
  renderedAdminPages.add(pageName)
  syncEditorVisibilityForPage(pageName)
  scheduleProductHorizontalScrollUpdate()
  const nextScrollTop = scrollTop ? 0 : (adminPageScrollPositions.get(pageName) || 0)
  requestAnimationFrame(() => window.scrollTo({ top: nextScrollTop, behavior: 'auto' }))
}

function showApp() {
  $('#loginScreen').classList.add('is-hidden')
  $('#appShell').classList.remove('is-hidden')
  document.querySelectorAll('.owner-only').forEach(element => {
    element.classList.toggle('is-hidden', state.currentUser?.role !== 'owner')
  })
  $('#currentAdminLabel').textContent = state.currentUser
    ? `${state.currentUser.username} · ${state.currentUser.role === 'owner' ? '主管理员' : '普通管理员'}`
    : ''
  restoreOpenAdminPages()
  scheduleProductHorizontalScrollUpdate()
  maybeOpenDouyinDaily()
}

function showLogin(message = '') {
  state.currentUser = null
  state.adminUsers = []
  $('#appShell').classList.add('is-hidden')
  scheduleProductHorizontalScrollUpdate()
  $('#loginScreen').classList.remove('is-hidden')
  $('#loginMessage').textContent = message
}

async function loadProducts() {
  try {
    const [productResult, settingsResult, categoryResult, currentUserResult] = await Promise.all([
      api('/api/admin/products'),
      api('/api/admin/store-settings'),
      api('/api/admin/categories'),
      api('/api/auth/me')
    ])
    state.products = productResult.data
    state.settings = settingsResult.data
    state.currentUser = currentUserResult.data
    renderAdminBrand(settingsResult.data)
    state.categories = categoryResult.data
    state.storeIcon = settingsResult.data.storeIcon || ''
    state.homeHeroImages = Array.isArray(settingsResult.data.homeHeroImages) && settingsResult.data.homeHeroImages.length
      ? [...settingsResult.data.homeHeroImages]
      : (settingsResult.data.homeHeroImage ? [settingsResult.data.homeHeroImage] : [])
    showApp()
    render()
    renderSettingsForm()
    showAdminPage(adminPageFromHash(), { scrollTop: false, renderPage: false })
    loadIssues()
  } catch (error) {
    if (error.status === 401) showLogin()
    else toast(error.message)
  }
}

// Data problems every admin should see and fix (currently: image files that are
// missing on the server). The server re-checks whenever data changes, so an entry
// disappears by itself once the image has been re-uploaded and saved.
async function loadIssues({ announce = false } = {}) {
  try {
    const { data } = await api('/api/admin/issues')
    state.issues = data.issues || []
    state.issuesCheckedAt = data.checkedAt || ''
    if (announce) toast(state.issues.length ? `发现 ${state.issues.length} 个待处理问题` : '检查完成，暂无待处理问题')
  } catch (error) {
    if (announce && error.status !== 401) toast(error.message)
    return
  }
  renderIssueIndicators()
  if (activeAdminPage === 'issues') renderIssues()
}

function renderIssueIndicators() {
  const count = state.issues.length
  $('#issueNavBadge').textContent = count
  $('#issueNavBadge').classList.toggle('is-hidden', !count)
  $('#issueAlertCount').textContent = count
  $('#issueAlert').classList.toggle('is-hidden', !count || activeAdminPage === 'issues')
}

function issueTitle(issue) {
  return issue.target === 'product' ? `${issue.code ? `${issue.code} · ` : ''}${issue.name}` : issue.name
}

function issueSummary(issue) {
  return issue.problems.map(problem => `${problem.label} ${problem.count} 张`).join('、')
}

function renderIssues() {
  const kinds = { category: '分类', settings: '店铺设置' }
  $('#issuesList').innerHTML = state.issues.map((issue, index) => {
    const kind = issue.target === 'product' ? (issue.status === 'published' ? '已上架商品' : '草稿商品') : (kinds[issue.target] || '店铺设置')
    return `<article class="issue-item">
      <div><span class="issue-kind">${kind}</span><h3>${escapeHtml(issueTitle(issue))}</h3><p>图片文件已丢失：${escapeHtml(issueSummary(issue))}</p></div>
      <button type="button" class="primary-button" data-issue-detail="${index}">查看详情</button>
    </article>`
  }).join('')
  $('#issuesEmpty').classList.toggle('is-hidden', state.issues.length > 0)
  $('#issuesMeta').textContent = state.issuesCheckedAt ? `最近检查：${new Date(state.issuesCheckedAt).toLocaleString('zh-CN')}` : ''
}

// Always edit the latest saved version: the list on this page may be outdated if
// another admin, or an inventory import, changed the product after it was loaded.
let productEditorLoading = false
async function openProductEditor(id) {
  if (productEditorLoading) return
  productEditorLoading = true
  try {
    const { data } = await api(`/api/admin/products/${Number(id)}`)
    const index = state.products.findIndex(item => item.id === data.id)
    if (index >= 0) state.products[index] = data
    openDrawer(data)
  } catch (error) {
    if (error.status === 401) showLogin()
    else toast(error.status === 404 ? '商品不存在或已被删除，请刷新页面' : `读取商品最新资料失败：${error.message}`)
  } finally {
    productEditorLoading = false
  }
}

function renderStoreIconPreview() {
  const preview = $('#storeIconPreview')
  const name = $('#storeSettingsForm').elements.storeName.value.trim() || state.settings?.storeName || '店铺'
  preview.innerHTML = state.storeIcon
    ? `<img src="${escapeHtml(state.storeIcon)}" alt="店铺图标" />`
    : `<span>${escapeHtml(name.slice(0, 2).toUpperCase())}</span>`
}

const homeHeroMetadataCache = new Map()

function formatFileSize(bytes) {
  const value = Math.max(0, Number(bytes) || 0)
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(value >= 100 * 1024 ? 0 : 1)} KB`
  return `${(value / 1024 / 1024).toFixed(2)} MB`
}

function homeHeroAssessment({ width, height, bytes }) {
  if (bytes > 15 * 1024 * 1024) return { text: '文件超过15MB', className: 'warning' }
  if (width < 750 || height < 390) return { text: '像素偏小', className: 'warning' }
  const ratioDifference = Math.abs(width / height - 750 / 390)
  if (ratioDifference > 0.22) return { text: '可用 · 满铺时会裁切', className: 'notice' }
  return { text: '尺寸可用', className: 'ready' }
}

async function homeHeroMetadata(url) {
  if (!homeHeroMetadataCache.has(url)) {
    homeHeroMetadataCache.set(url, api(`/api/admin/image-metadata?url=${encodeURIComponent(url)}`).then(result => result.data))
  }
  return homeHeroMetadataCache.get(url)
}

function refreshHomeHeroMetadata() {
  document.querySelectorAll('[data-home-hero-meta]').forEach(async element => {
    const index = Number(element.dataset.homeHeroMeta)
    const url = state.homeHeroImages[index]
    if (!url) return
    try {
      const metadata = await homeHeroMetadata(url)
      if (!element.isConnected || state.homeHeroImages[index] !== url) return
      const assessment = homeHeroAssessment(metadata)
      element.innerHTML = `
        <div><strong>${metadata.width.toLocaleString('zh-CN')} × ${metadata.height.toLocaleString('zh-CN')} px</strong><span>${formatFileSize(metadata.bytes)}</span></div>
        <small class="${assessment.className}">${assessment.text}</small>
      `
    } catch {
      if (element.isConnected && state.homeHeroImages[index] === url) {
        element.innerHTML = '<div><strong>像素与大小读取失败</strong></div><small class="warning">请重新上传图片</small>'
      }
    }
  })
}

function renderHomeHeroPreview() {
  $('#homeHeroPreview').innerHTML = state.homeHeroImages.length
    ? state.homeHeroImages.map((url, index) => `<div class="home-hero-preview-item">
        <img src="${escapeHtml(url)}" alt="首页轮播图 ${index + 1}" loading="lazy" decoding="async" />
        <span>${index === 0 ? '默认图' : `第 ${index + 1} 张`}</span>
        <div class="home-hero-preview-meta" data-home-hero-meta="${index}">
          <div><strong>正在读取像素与大小…</strong></div>
          <small>建议 1500 × 780 px</small>
        </div>
        <div class="home-hero-preview-actions">
          <button type="button" data-hero-action="previous" data-hero-index="${index}" ${index === 0 ? 'disabled' : ''}>前移</button>
          <button type="button" data-hero-action="next" data-hero-index="${index}" ${index === state.homeHeroImages.length - 1 ? 'disabled' : ''}>后移</button>
          <button type="button" data-hero-action="remove" data-hero-index="${index}">删除</button>
        </div>
      </div>`).join('')
    : '<div class="home-hero-empty">还没有轮播图片，小程序将使用默认图片。</div>'
  refreshHomeHeroMetadata()
}

function renderSettingsForm() {
  if (!state.settings) return
  const form = $('#storeSettingsForm')
  form.elements.storeName.value = state.settings.storeName || ''
  form.elements.homeEyebrow.value = state.settings.homeEyebrow || ''
  form.elements.homeSubtitle.value = state.settings.homeSubtitle || ''
  form.elements.searchPlaceholder.value = state.settings.searchPlaceholder || ''
  form.elements.heroNote.value = state.settings.heroNote || ''
  form.elements.homeHeroImageMode.value = state.settings.homeHeroImageMode || 'aspectFill'
  form.elements.categoryTitle.value = state.settings.categoryTitle || ''
  form.elements.categorySubtitle.value = state.settings.categorySubtitle || ''
  form.elements.categoryMoreText.value = state.settings.categoryMoreText || ''
  form.elements.homeServices.value = (state.settings.homeServices || []).join(', ')
  form.elements.profileLayout.value = state.settings.profileLayout || 'member'
  form.elements.profilePageTitle.value = state.settings.profilePageTitle || '我的'
  form.elements.profileTitle.value = state.settings.profileTitle || ''
  form.elements.profileSubtitle.value = state.settings.profileSubtitle || ''
  form.elements.serviceTitle.value = state.settings.serviceTitle || '常用服务'
  form.elements.services.value = (state.settings.services || []).join(', ')
  form.elements.profileAboutTitle.value = state.settings.profileAboutTitle || ''
  form.elements.productFeatures.value = (state.settings.productFeatures || []).join(', ')
  form.elements.aboutText.value = state.settings.aboutText || ''
  form.elements.footerText.value = state.settings.footerText || ''
  $('#storeIconUrl').value = state.storeIcon || ''
  $('#settingsMessage').textContent = ''
  renderStoreIconPreview()
  renderHomeHeroPreview()
}

function renderCategoryManagement() {
  const productById = new Map(state.products.map(product => [product.id, product]))
  $('#categoryManagementList').innerHTML = state.categories.map((category, index) => {
    const orderedProducts = (category.productIds || []).map(id => productById.get(id)).filter(Boolean)
    const expanded = state.expandedCategoryId === category.id
    return `
      <article class="category-management-item ${expanded ? 'is-expanded' : ''}" data-category-row="${category.id}">
        <label class="category-position-control">
          <span>排序</span>
          <input type="number" inputmode="numeric" min="1" max="${state.categories.length}" step="1" value="${index + 1}" data-category-position="${category.id}" aria-label="${escapeHtml(category.name)}的大类排序位置" />
        </label>
        <div class="category-cover" style="background-color:${escapeHtml(category.tone)}22;color:${escapeHtml(category.tone)};">
          ${category.image ? `<img src="${escapeHtml(category.image)}" alt="${escapeHtml(category.name)}首页图片" loading="lazy" decoding="async" />` : `<span>${escapeHtml(category.icon || category.name.slice(0, 2))}</span>`}
        </div>
        <div class="category-edit-fields">
          <label><span>分类名称</span><input data-category-name="${category.id}" value="${escapeHtml(category.name)}" maxlength="30" /></label>
          <label class="category-image-link"><span>分类图片链接（自动下载到本服务器）</span><input type="text" inputmode="url" data-category-image-url="${category.id}" value="${escapeHtml(category.image || '')}" placeholder="粘贴公开 HTTPS 图片链接" /></label>
          <small>${category.count || 0} 款已上架商品</small>
        </div>
        <div class="category-item-actions">
          <button type="button" class="category-products-button" data-category-toggle="${category.id}">${expanded ? '收起商品' : `商品排序 ${orderedProducts.length}`}</button>
          <button type="button" data-category-save="${category.id}">保存</button>
          <button type="button" data-category-image="${category.id}">换图</button>
          <button type="button" data-category-move="up" data-id="${category.id}" ${index === 0 ? 'disabled' : ''} title="分类上移">↑</button>
          <button type="button" data-category-move="down" data-id="${category.id}" ${index === state.categories.length - 1 ? 'disabled' : ''} title="分类下移">↓</button>
          <button type="button" class="category-delete-button" data-category-delete="${category.id}">删除分类</button>
        </div>
        ${expanded ? `<section class="category-product-order">
          <div class="category-product-order-head"><strong>分类下商品顺序</strong><span>共 ${orderedProducts.length} 款 · 输入位置数字后立即保存</span></div>
          <div class="category-product-order-list">
            ${orderedProducts.length ? orderedProducts.map((product, productIndex) => `
              <div class="category-product-order-item">
                <img src="${escapeHtml(imageUrl(product.images[0]))}" alt="" loading="lazy" decoding="async" />
                <div><strong>${escapeHtml(product.name)}</strong><small>${escapeHtml(product.code)}</small></div>
                <label><span>位置（1–${orderedProducts.length}）</span><input type="number" inputmode="numeric" min="1" max="${orderedProducts.length}" step="1" value="${productIndex + 1}" data-category-product-position="${category.id}" data-product-id="${product.id}" aria-label="${escapeHtml(product.name)}在${escapeHtml(category.name)}中的位置" /></label>
              </div>
            `).join('') : '<div class="category-product-order-empty">该分类暂无已上架商品</div>'}
          </div>
        </section>` : ''}
      </article>
    `
  }).join('')
}

function renderSharedAdminData() {
  const all = state.products
  const category = $('#categoryFilter').value

  $('#totalCount').textContent = all.length
  $('#publishedCount').textContent = all.filter(item => item.status === 'published').length
  $('#draftCount').textContent = all.filter(item => item.status === 'draft').length
  $('#lowStockCount').textContent = all.filter(item => orderedColorSizeStocks(item).some(group => group.sizes.some(({ quantity }) => quantity <= 5))).length
  $('#categoryCount').textContent = new Set(all.flatMap(productCategoryNames)).size
  const categoryNames = state.categories.map(item => item.name)
  const selectedCategory = categoryNames.includes(category) ? category : 'all'
  $('#categoryOptions').innerHTML = categoryNames.map(name => `<option value="${escapeHtml(name)}"></option>`).join('')
  $('#categoryFilter').innerHTML = `<option value="all">全部分类</option>${categoryNames.map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('')}`
  $('#categoryFilter').value = selectedCategory
}

function renderProductTable() {
  const all = state.products
  const globalProductPosition = new Map(all.map((product, index) => [product.id, index + 1]))
  const query = $('#searchInput').value.trim().toLowerCase()
  const status = $('#statusFilter').value
  const category = $('#categoryFilter').value
  const selectedCategory = category === 'all' ? null : state.categories.find(item => item.name === category)
  const categoryProductPosition = new Map((selectedCategory?.productIds || []).map((id, index) => [Number(id), index + 1]))
  const colorImageStatus = $('#colorImageFilter').value
  let filtered = all.filter(product => {
    const colors = product.colors || []
    const mappedColors = colors.filter(color => (product.colorGalleries?.[color] || []).length || product.colorImages?.[color]).length
    const colorImagesComplete = !colors.length || mappedColors === colors.length
    const matchesQuery = !query || `${product.code} ${product.name} ${productCategoryNames(product).join(' ')}`.toLowerCase().includes(query)
    const matchesStatus = status === 'all' || product.status === status
    const matchesCategory = category === 'all' || productCategoryNames(product).includes(category)
    const matchesColorImages = colorImageStatus === 'all' || (colorImageStatus === 'complete' ? colorImagesComplete : !colorImagesComplete)
    return matchesQuery && matchesStatus && matchesCategory && matchesColorImages
  })
  if (selectedCategory) {
    filtered = filtered.slice().sort((left, right) =>
      (categoryProductPosition.get(left.id) ?? Number.MAX_SAFE_INTEGER)
      - (categoryProductPosition.get(right.id) ?? Number.MAX_SAFE_INTEGER)
    )
  }
  const totalPages = Math.max(1, Math.ceil(filtered.length / state.productPageSize))
  state.productPage = Math.min(Math.max(1, state.productPage), totalPages)
  const pageStart = (state.productPage - 1) * state.productPageSize
  const visible = filtered.slice(pageStart, pageStart + state.productPageSize)

  $('#productRows').innerHTML = visible.map(product => {
    const sizeDetails = orderedSizeStocks(product)
    const colorDetails = orderedColorSizeStocks(product)
    const colorCount = (product.colors || []).length
    const mappedColorCount = (product.colors || []).filter(color => (product.colorGalleries?.[color] || []).length || product.colorImages?.[color]).length
    const colorImagesComplete = !colorCount || mappedColorCount === colorCount
    const hasLowStock = colorDetails.some(group => group.sizes.some(({ quantity }) => quantity <= 5))
    const price = formatPrice(product.price)
    const productPosition = selectedCategory ? categoryProductPosition.get(product.id) : globalProductPosition.get(product.id)
    const positionLimit = selectedCategory ? categoryProductPosition.size : all.length
    const positionUnavailable = !productPosition
    const positionScope = selectedCategory ? '分类内' : '全部'
    return `
    <tr>
      <td><div class="product-cell"><img class="product-thumb" src="${escapeHtml(imageUrl(product.images[0]))}" alt="" loading="lazy" decoding="async" /><div><strong>${escapeHtml(product.name)}</strong><small class="product-location">货位：${escapeHtml(product.subtitle || '未设置')}</small><small class="product-code">款号：${escapeHtml(product.code)}</small>${colorCount ? `<small class="product-color-image-status ${colorImagesComplete ? 'complete' : 'incomplete'}">颜色图 ${mappedColorCount}/${colorCount}${colorImagesComplete ? ' 已对应' : ' 待完善'}</small>` : ''}</div></div></td>
      <td class="product-sort-cell"><label class="product-position-control"><input type="number" inputmode="numeric" min="1" max="${positionLimit}" step="1" value="${productPosition || ''}" data-product-position="${product.id}" data-position-category-id="${selectedCategory?.id || ''}" aria-label="${escapeHtml(product.name)}的${positionScope}排序位置" ${positionUnavailable ? 'disabled' : ''} /><small>${positionUnavailable ? '上架后排序' : `${positionScope} 1–${positionLimit}`}</small></label></td>
      <td>${escapeHtml(productCategoryNames(product).join('、'))}</td>
      <td class="price-cell"><span class="price-currency">¥</span><strong class="price-number"><span class="price-integer">${price.integer}</span><span class="price-decimal">.${price.decimal}</span></strong><small class="price-unit"> / ${escapeHtml(product.unit)}</small></td>
      <td class="inventory-cell">
        <div class="inventory-total"><span class="stock-badge ${Number(product.stock) === 0 ? 'out' : hasLowStock ? 'low' : 'normal'}">总库存 ${Number(product.stock)} ${escapeHtml(product.unit)}</span><small>${sizeDetails.length} 个尺码</small></div>
        <div class="color-stock-detail">${colorDetails.map(group => `<div class="color-stock-group"><strong>${escapeHtml(group.color)}</strong><div class="stock-detail-list">${group.sizes.map(({ size, quantity }) => {
          const level = stockLevel(quantity)
          return `<span class="size-quantity-chip ${level.className}" title="${escapeHtml(group.color)} / ${escapeHtml(size)}：${quantity}（${level.label}）"><b>${escapeHtml(size)}</b><i>${quantity}</i></span>`
        }).join('')}</div></div>`).join('')}</div>
      </td>
      <td><div class="row-actions"><button data-action="toggle" data-id="${product.id}">${product.status === 'published' ? '下架' : '上架'}</button><button data-action="edit" data-id="${product.id}">编辑</button></div></td>
      <td><span class="status-badge ${product.status}"><i class="dot ${product.status === 'published' ? 'green' : 'amber'}"></i>${product.status === 'published' ? '已上架' : '草稿'}</span></td>
      <td>${new Date(product.updatedAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}</td>
    </tr>
  `}).join('')
  $('#emptyState').classList.toggle('is-hidden', visible.length > 0)
  $('#productSortHeader').textContent = selectedCategory ? '分类内排序' : '全局排序'
  $('#productVisibleCount').textContent = `共 ${filtered.length.toLocaleString('zh-CN')} 款`
  $('#productPageSelect').innerHTML = Array.from(
    { length: totalPages },
    (_, index) => `<option value="${index + 1}"${index + 1 === state.productPage ? ' selected' : ''}>${index + 1}</option>`
  ).join('')
  $('#productTotalPages').textContent = totalPages
  $('#productPrevious').disabled = state.productPage <= 1
  $('#productNext').disabled = state.productPage >= totalPages
  scheduleProductHorizontalScrollUpdate()
}

function scrollProductTableToTop() {
  document.querySelector('#products .panel-toolbar')?.scrollIntoView({ block: 'start', behavior: 'smooth' })
}

function scrollInventoryMappingToTop() {
  document.querySelector('#inventory-mappings .inventory-mapping-toolbar')?.scrollIntoView({ block: 'start', behavior: 'smooth' })
}

function scrollMediaManagementToTop() {
  document.querySelector('#media .media-management-toolbar')?.scrollIntoView({ block: 'start', behavior: 'smooth' })
}

function scrollUnmatchedReportToTop() {
  const tableWrap = $('#unmatchedReportModal .unmatched-report-table-wrap')
  if (tableWrap) tableWrap.scrollTop = 0
}

function render() {
  renderSharedAdminData()
  const pageName = adminPageFromHash()
  if (pageName === 'products') renderProductTable()
  if (pageName === 'homepage') renderHomepageOverview(state.products)
  if (pageName === 'categories') renderCategoryManagement()
  if (pageName === 'media') renderMediaProducts()
  if (pageName === 'accounts' && state.currentUser?.role === 'owner') renderAdminUsers()
  renderedAdminPages.add(pageName)
}

function formatAdminTime(value) {
  if (!value) return '尚未登录'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

function renderAdminUsers() {
  const users = state.adminUsers || []
  $('#adminUserCount').textContent = `${users.length} 个账号`
  $('#adminUserRows').innerHTML = users.map(user => {
    const isCurrent = Number(user.id) === Number(state.currentUser?.id)
    const isOwner = user.role === 'owner'
    return `
      <tr data-admin-user-id="${user.id}">
        <td><div class="account-identity"><strong>${escapeHtml(user.username)}</strong>${isCurrent ? '<small>当前账号</small>' : ''}<span>创建人：${escapeHtml(user.createdBy || '系统')}</span></div></td>
        <td><span class="account-role ${isOwner ? 'owner' : ''}">${isOwner ? '主管理员' : '普通管理员'}</span></td>
        <td>${escapeHtml(formatAdminTime(user.lastLoginAt))}</td>
        <td><div class="account-password-reset"><input type="password" autocomplete="new-password" minlength="6" maxlength="128" placeholder="输入至少6位新密码" data-admin-password="${user.id}" /><button type="button" data-reset-admin-password="${user.id}">保存新密码</button></div></td>
        <td><button type="button" class="account-delete" data-delete-admin-user="${user.id}" ${isOwner || isCurrent ? 'disabled' : ''}>删除账号</button></td>
      </tr>
    `
  }).join('')
  $('#adminUserEmpty').classList.toggle('is-hidden', users.length > 0)
}

async function loadAdminUsers() {
  if (state.currentUser?.role !== 'owner') return
  try {
    const result = await api('/api/admin/users')
    state.adminUsers = result.data
    renderAdminUsers()
  } catch (error) {
    if (error.status === 401) showLogin('登录已过期，请重新登录')
    else toast(error.message)
  }
}

function renderMediaProducts() {
  const grid = $('#mediaProductGrid')
  if (!grid) return
  const query = $('#mediaSearchInput').value.trim().toLowerCase()
  const filter = $('#mediaCompletenessFilter').value
  const filtered = state.products.filter(product => {
    const colorCount = (product.colors || []).length
    const mappedColorCount = (product.colors || []).filter(color => (product.colorGalleries?.[color] || []).length || product.colorImages?.[color]).length
    const complete = (product.images || []).length > 0 && (!colorCount || mappedColorCount === colorCount)
    const matchesQuery = !query || `${product.code} ${product.name}`.toLowerCase().includes(query)
    const matchesFilter = filter === 'all' || (filter === 'complete' ? complete : !complete)
    return matchesQuery && matchesFilter
  })
  const totalPages = Math.max(1, Math.ceil(filtered.length / state.mediaPageSize))
  state.mediaPage = Math.min(Math.max(1, state.mediaPage), totalPages)
  const start = (state.mediaPage - 1) * state.mediaPageSize
  const visible = filtered.slice(start, start + state.mediaPageSize)
  grid.innerHTML = visible.map(product => {
    const colorCount = (product.colors || []).length
    const mappedColorCount = (product.colors || []).filter(color => (product.colorGalleries?.[color] || []).length || product.colorImages?.[color]).length
    const complete = (product.images || []).length > 0 && (!colorCount || mappedColorCount === colorCount)
    return `
      <article class="media-product-card">
        <img src="${escapeHtml(imageUrl(product.images?.[0]))}" alt="" loading="lazy" decoding="async" />
        <div class="media-product-info">
          <h3>${escapeHtml(product.name)}</h3>
          <small>款号：${escapeHtml(product.code)}</small>
          <div class="media-counts">
            <span class="${(product.images || []).length ? '' : 'incomplete'}">主图 ${(product.images || []).length}</span>
            <span class="${!colorCount || mappedColorCount === colorCount ? '' : 'incomplete'}">颜色图 ${mappedColorCount}/${colorCount}</span>
            <span>详情图 ${(product.detailImages || []).length}</span>
            <span>实拍图 ${(product.realImages || []).length}</span>
          </div>
          <div class="media-product-actions">
            <em class="${complete ? '' : 'incomplete'}">${complete ? '主要图片已完整' : '主要图片待完善'}</em>
            <button type="button" data-media-edit="${product.id}">编辑图片</button>
          </div>
        </div>
      </article>
    `
  }).join('')
  $('#mediaProductCount').textContent = `${filtered.length.toLocaleString('zh-CN')} 款商品`
  renderPaginationSelector('#mediaPageSelect', '#mediaTotalPages', state.mediaPage, totalPages)
  $('#mediaPrevious').disabled = state.mediaPage <= 1
  $('#mediaNext').disabled = state.mediaPage >= totalPages
  $('#mediaProductEmpty').classList.toggle('is-hidden', visible.length > 0)
}

function openDrawer(product = null) {
  state.editingId = product?.id || null
  state.editingRevision = product?.revision || ''
  state.images = [...(product?.images || [])]
  state.posterImage = product?.posterImage || ''
  state.colorGalleries = Object.fromEntries((product?.colors || []).map(color => {
    const savedGallery = product?.colorGalleries?.[color]
    const fallback = product?.colorImages?.[color]
    return [color, Array.isArray(savedGallery) && savedGallery.length ? [...savedGallery] : (fallback ? [fallback] : [])]
  }))
  state.detailImages = [...(product?.detailImages || [])]
  state.realImages = (product?.realImages || []).map(item => ({ ...item }))
  state.sizeStocks = { ...(product?.sizeStocks || {}) }
  state.colorSizeStocks = Object.fromEntries((product?.colors || []).map(color => [color, { ...(product?.colorSizeStocks?.[color] || {}) }]))
  state.specialSizePrices = (product?.specialSizePrices || []).map(item => ({ ...item }))
  // 库存和货位以系统为准（ERP 同步的商品）：shown, not editable here
  state.erpManaged = Boolean(product?.erpManaged)
  const form = $('#productForm')
  form.reset()
  form.elements.code.value = product?.code || ''
  form.elements.name.value = product?.name || ''
  form.elements.subtitle.value = product?.subtitle || ''
  form.elements.subtitle.disabled = state.erpManaged
  form.elements.subtitle.title = state.erpManaged ? '货位以系统（ERP）为准，自动同步，请在系统里改' : ''
  form.elements.category.value = product?.category || ''
  form.elements.displayCategory.value = product?.displayCategory || product?.category || ''
  form.elements.badge.value = product?.badge || ''
  form.elements.price.value = product?.price ?? ''
  form.elements.stock.value = product?.stock ?? 0
  form.elements.unit.value = product?.unit || '件'
  form.elements.fabric.value = product?.fabric || ''
  form.elements.style.value = product?.style || ''
  form.elements.fit.value = product?.fit || ''
  form.elements.colors.value = (product?.colors || []).join(', ')
  form.elements.sizes.value = (product?.sizes || []).join(', ')
  form.elements.detailText.value = product?.detailText || ''
  form.elements.sortOrder.value = product?.sortOrder || 0
  form.elements.status.value = product?.status || 'draft'
  $('#drawerTitle').textContent = product ? '编辑商品' : '新增商品'
  $('#deleteProductButton').classList.toggle('is-hidden', !product)
  $('#formMessage').textContent = ''
  renderProductCategoryChoices(productCategoryNames(product))
  renderSpecialSizePrices()
  renderSizeStocks(state.colorSizeStocks)
  renderImages()
  renderPosterImage()
  renderColorGalleries()
  renderDetailImages()
  renderRealImages()
  $('#drawerBackdrop').classList.remove('is-hidden')
  $('#editorDrawer').classList.remove('is-hidden')
  state.editorSessionOpen = true
  document.body.classList.add('editor-open')
  $('#editorScrollArea').scrollTop = 0
  setEditorSectionActive('editorBasic')
  setTimeout(() => {
    updateEditorScrollSlider()
    form.elements.code.focus()
  }, 80)
}

function readProductCategories() {
  const primary = $('#productForm').elements.category.value.trim()
  const checked = [...document.querySelectorAll('[data-product-category-choice]:checked')].map(input => input.value)
  return [...new Set([primary, ...checked].filter(Boolean))]
}

function renderProductCategoryChoices(selected = readProductCategories()) {
  const primary = $('#productForm').elements.category.value.trim()
  const selectedNames = new Set([primary, ...selected].filter(Boolean))
  const categories = state.categories
  $('#productCategoryChoices').innerHTML = categories.length
    ? categories.map(category => `<label class="product-category-choice"><input type="checkbox" value="${escapeHtml(category.name)}" data-product-category-choice ${selectedNames.has(category.name) ? 'checked' : ''} /><span>${escapeHtml(category.name)}</span></label>`).join('')
    : '<span class="image-empty">暂无可选分类</span>'
}

function closeDrawer() {
  state.editorSessionOpen = false
  $('#drawerBackdrop').classList.add('is-hidden')
  $('#editorDrawer').classList.add('is-hidden')
  document.body.classList.remove('editor-open')
}

function syncEditorVisibilityForPage(pageName) {
  const visible = state.editorSessionOpen && pageName === 'products'
  $('#drawerBackdrop').classList.toggle('is-hidden', !visible)
  $('#editorDrawer').classList.toggle('is-hidden', !visible)
  document.body.classList.toggle('editor-open', visible)
}

function setEditorSectionActive(sectionId) {
  document.querySelectorAll('[data-editor-target]').forEach(button => {
    button.classList.toggle('active', button.dataset.editorTarget === sectionId)
  })
}

function renderImages() {
  $('#imageGrid').innerHTML = state.images.length
    ? state.images.map((url, index) => `<div class="image-item main-image-item">
        <div class="image-item-visual">
          <img src="${escapeHtml(url)}" alt="商品图片 ${index + 1}" loading="lazy" decoding="async" />
          <span class="image-index">主图 ${index + 1}</span>
          <button type="button" data-remove-image="${index}" aria-label="移除图片">×</button>
        </div>
        <small class="image-file-metadata" data-image-metadata data-image-url="${escapeHtml(url)}">正在读取图片信息…</small>
      </div>`).join('')
    : '<div class="image-empty">还没有商品图片，可先保存文字信息，稍后再添加。</div>'
  hydrateImageMetadata($('#imageGrid'))
}

function renderPosterImage() {
  $('#posterImagePreview').innerHTML = state.posterImage
    ? `<div class="poster-image-item">
        <img src="${escapeHtml(state.posterImage)}" alt="商品海报" loading="lazy" decoding="async" />
        <small class="image-file-metadata" data-image-metadata data-image-url="${escapeHtml(state.posterImage)}">正在读取图片信息…</small>
        <button type="button" id="removePosterImageButton">删除海报</button>
      </div>`
    : '<div class="poster-image-empty">还没有上传海报。上传后，顾客点击商品页“海报”即可查看。</div>'
  hydrateImageMetadata($('#posterImagePreview'))
}

function renderColorGalleries() {
  const colors = splitList($('#productForm').elements.colors.value)
  if (!colors.length) {
    state.colorGalleries = {}
    $('#colorGalleryList').innerHTML = '<div class="image-empty">请先填写商品颜色，再分别添加每个颜色的商品图片。</div>'
    return
  }
  const nextColorGalleries = {}
  const mappedCount = colors.filter(color => Array.isArray(state.colorGalleries[color]) && state.colorGalleries[color].length).length
  $('#colorGalleryList').innerHTML = `<div class="color-gallery-summary">已准确对应 ${mappedCount} / ${colors.length} 个颜色；未设置的颜色在小程序中暂用商品默认主图。</div>` + colors.map(color => {
    const gallery = Array.isArray(state.colorGalleries[color]) ? [...state.colorGalleries[color]] : []
    nextColorGalleries[color] = gallery
    const images = gallery.map((url, imageIndex) => `<div class="color-gallery-image">
      <img src="${escapeHtml(url)}" alt="${escapeHtml(color)}商品图片 ${imageIndex + 1}" loading="lazy" decoding="async" />
      <span class="color-gallery-image-label">${imageIndex === 0 ? '封面' : `第 ${imageIndex + 1} 张`}</span>
      <small class="image-file-metadata" data-image-metadata data-image-url="${escapeHtml(url)}">正在读取图片信息…</small>
      <div class="color-gallery-actions">
        <button type="button" data-gallery-action="previous" data-gallery-color="${escapeHtml(color)}" data-gallery-index="${imageIndex}" ${imageIndex === 0 ? 'disabled' : ''}>前移</button>
        <button type="button" data-gallery-action="next" data-gallery-color="${escapeHtml(color)}" data-gallery-index="${imageIndex}" ${imageIndex === gallery.length - 1 ? 'disabled' : ''}>后移</button>
        <button type="button" data-gallery-action="remove" data-gallery-color="${escapeHtml(color)}" data-gallery-index="${imageIndex}">删除</button>
      </div>
    </div>`).join('')
    return `<section class="color-gallery-item">
      <div class="color-gallery-item-head">
        <div class="color-gallery-title"><strong>${escapeHtml(color)}</strong><span class="color-gallery-count">${gallery.length} 张</span></div>
        <label class="color-gallery-upload">＋ 单独添加图片<input type="file" accept="image/png,image/jpeg,image/webp" multiple hidden data-color-gallery-upload="${escapeHtml(color)}" /></label>
      </div>
      <div class="image-link-row color-gallery-link-row"><input type="text" inputmode="url" data-color-gallery-url="${escapeHtml(color)}" placeholder="粘贴${escapeHtml(color)}图片 HTTPS 链接（自动保存到本服务器）" /><button type="button" data-color-gallery-link="${escapeHtml(color)}">导入到服务器</button></div>
      ${images ? `<div class="color-gallery-images">${images}</div>` : '<div class="color-gallery-empty">未设置专属图片；前端暂用商品默认主图。请上传确认属于这个颜色的图片。</div>'}
    </section>`
  }).join('')
  state.colorGalleries = nextColorGalleries
  hydrateImageMetadata($('#colorGalleryList'))
}

function renderDetailImages() {
  $('#detailImageGrid').innerHTML = state.detailImages.length
    ? state.detailImages.map((url, index) => `<div class="image-item detail-image-item">
        <div class="image-item-visual">
          <img src="${escapeHtml(url)}" alt="详情图片 ${index + 1}" loading="lazy" decoding="async" />
          <span class="image-index">详情 ${index + 1}</span>
        </div>
        <div class="detail-image-actions">
          <button type="button" data-detail-image-action="previous" data-detail-image-index="${index}" ${index === 0 ? 'disabled' : ''}>前移</button>
          <button type="button" data-detail-image-action="next" data-detail-image-index="${index}" ${index === state.detailImages.length - 1 ? 'disabled' : ''}>后移</button>
          <button type="button" data-detail-image-action="remove" data-detail-image-index="${index}">删除</button>
        </div>
      </div>`).join('')
    : '<div class="image-empty">还没有详情长图，商品详情页会先使用主图。</div>'
}

function renderRealImages() {
  const categories = ['正面实拍', '背面实拍', '细节特写', '颜色展示', '穿着效果', '实物展示']
  $('#realImageGrid').innerHTML = state.realImages.length
    ? state.realImages.map((item, index) => `<div class="real-image-item"><img src="${escapeHtml(item.url)}" alt="实拍图 ${index + 1}" loading="lazy" decoding="async" /><select data-real-category="${index}" aria-label="实拍图 ${index + 1} 分类">${categories.map(category => `<option value="${category}" ${item.category === category ? 'selected' : ''}>${category}</option>`).join('')}</select><button type="button" data-remove-real-image="${index}" aria-label="移除实拍图">×</button></div>`).join('')
    : '<div class="image-empty">还没有实拍图，可上传后为每张图选择分类。</div>'
}

function fileDataUrl(file, onProgress) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error(`${file.name || '文件'}读取失败，请重新选择`))
    reader.onabort = () => reject(new Error(`${file.name || '文件'}读取已取消`))
    reader.onprogress = event => {
      if (event.lengthComputable) onProgress?.(event.loaded, event.total)
    }
    reader.readAsDataURL(file)
  })
}

async function uploadFiles(files, { title = '上传图片', purpose = 'general' } = {}) {
  if (state.uploadInProgress || state.inventoryImportInProgress) throw new Error('已有文件正在处理，请等待完成后再上传')
  const selectedFiles = [...files]
  if (!selectedFiles.length) return []
  selectedFiles.forEach(file => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error(`${file.name} 格式不支持，请使用 PNG、JPG 或 WebP`)
    if (file.size > 15 * 1024 * 1024) throw new Error(`${file.name} 超过15MB，请压缩后重新上传`)
  })
  const totalBytes = Math.max(1, selectedFiles.reduce((sum, file) => sum + file.size, 0))
  const urls = []
  let optimizedCount = 0
  let completedBytes = 0
  state.uploadInProgress = true
  setFileOperationsBusy(true)
  beginOperationProgress(title, `共 ${selectedFiles.length} 张，合计 ${formatFileSize(totalBytes)}`)
  try {
    for (const [index, file] of selectedFiles.entries()) {
      updateOperationProgress(
        completedBytes / totalBytes * 100,
        `正在读取第 ${index + 1}/${selectedFiles.length} 张：${file.name}`,
        '读取文件'
      )
      const dataUrl = await fileDataUrl(file)
      const result = await requestJsonWithUploadProgress('/api/admin/uploads', {
        fileName: file.name,
        dataUrl,
        purpose,
        mode: state.imageUploadMode
      }, {
        onProgress(loaded, total) {
          const currentRatio = total > 0 ? loaded / total : 0
          const uploadedBytes = completedBytes + file.size * currentRatio
          updateOperationProgress(
            uploadedBytes / totalBytes * 100,
            `第 ${index + 1}/${selectedFiles.length} 张：${file.name} · ${formatFileSize(Math.min(file.size, file.size * currentRatio))} / ${formatFileSize(file.size)}`
          )
        },
        onProcessing() {
          showOperationProcessing(`第 ${index + 1}/${selectedFiles.length} 张已传完，服务器正在保存：${file.name}`)
        }
      })
      urls.push(result.url)
      if (result.optimization?.changed) optimizedCount += 1
      completedBytes += file.size
      updateOperationProgress(completedBytes / totalBytes * 100, `已完成 ${index + 1}/${selectedFiles.length} 张`, '继续处理')
    }
    const modeMessage = state.imageUploadMode === 'original'
      ? '，已按“保留原图”保存；列表和分类页仍会自动使用轻量缩略图'
      : optimizedCount ? `，其中 ${optimizedCount} 张已按展示位置自动优化像素和体积` : '，图片尺寸已经符合当前展示位置'
    completeOperationProgress(`${selectedFiles.length} 张图片已上传到服务器${modeMessage}；请完成当前页面的保存。`)
    return urls
  } catch (error) {
    failOperationProgress(error.message)
    throw error
  } finally {
    state.uploadInProgress = false
    setFileOperationsBusy(false)
  }
}

function splitList(value) {
  return value.split(/[,，]/).map(item => item.trim()).filter(Boolean)
}

async function importImageUrl(value, { purpose = 'general' } = {}) {
  const raw = String(value || '').trim()
  if (!raw) throw new Error('请先粘贴图片链接。')
  if (/^\/(?:uploads|images)\//u.test(raw)) return raw
  if (state.uploadInProgress || state.inventoryImportInProgress) throw new Error('已有文件正在处理，请等待完成后再导入')
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:') throw new Error()
    state.uploadInProgress = true
    setFileOperationsBusy(true)
    beginOperationProgress('导入链接图片', url.hostname)
    showOperationProcessing('服务器正在下载、校验并保存图片；完成后只使用本服务器地址。')
    const result = await api('/api/admin/uploads/from-url', {
      method: 'POST',
      body: JSON.stringify({ url: url.href, purpose, mode: state.imageUploadMode })
    })
    if (!/^\/uploads\//u.test(result.url || '')) throw new Error()
    completeOperationProgress('图片已保存到本服务器；请完成当前页面的保存。')
    return result.url
  } catch (error) {
    const message = error.message === '已有文件正在处理，请等待完成后再导入'
      ? error.message
      : '图片链接导入失败；请确认是公开可访问的 HTTPS 图片，服务器会先下载后再保存。'
    failOperationProgress(message)
    throw new Error(message)
  } finally {
    state.uploadInProgress = false
    setFileOperationsBusy(false)
  }
}

function pushUniqueImage(list, url) {
  if (!list.includes(url)) list.push(url)
}

function readColorSizeStocks() {
  const result = {}
  document.querySelectorAll('[data-color-size-stock]').forEach(input => {
    const color = input.dataset.stockColor
    const size = input.dataset.stockSize
    if (!result[color]) result[color] = {}
    result[color][size] = Math.max(0, Math.trunc(Number(input.value) || 0))
  })
  return result
}

function aggregateSizeStocks(colorSizeStocks = readColorSizeStocks()) {
  const sizes = [...new Set(splitList($('#productForm').elements.sizes.value))]
  const colors = [...new Set(splitList($('#productForm').elements.colors.value))]
  return Object.fromEntries(sizes.map(size => [size, colors.reduce((sum, color) => sum + (Number(colorSizeStocks[color]?.[size]) || 0), 0)]))
}

function updateStockTotal() {
  state.colorSizeStocks = readColorSizeStocks()
  state.sizeStocks = aggregateSizeStocks(state.colorSizeStocks)
  const total = Object.values(state.sizeStocks).reduce((sum, quantity) => sum + quantity, 0)
  $('#productForm').elements.stock.value = total
  $('#stockTotalLabel').textContent = `合计 ${total}`
  const unit = $('#productForm').elements.unit.value.trim() || '件'
  document.querySelectorAll('[data-color-size-stock]').forEach(input => {
    const level = stockLevel(input.value)
    const item = input.closest('.size-stock-item')
    item.classList.remove('normal', 'low', 'out')
    item.classList.add(level.className)
    item.querySelector('.size-stock-state').textContent = level.label
    item.querySelector('.size-stock-unit').textContent = unit
  })
}

function renderSizeStocks(source = state.colorSizeStocks) {
  const sizes = [...new Set(splitList($('#productForm').elements.sizes.value))]
  const colors = [...new Set(splitList($('#productForm').elements.colors.value))]
  state.colorSizeStocks = Object.fromEntries(colors.map(color => [color, Object.fromEntries(sizes.map(size => [size, Math.max(0, Math.trunc(Number(source?.[color]?.[size]) || 0))]))]))
  const erpNote = state.erpManaged ? '<p class="erp-sync-note" style="margin:0 0 8px;color:#b45309">库存和货位以系统（ERP 总仓）为准，自动同步，这里不能改</p>' : ''
  $('#sizeStockGrid').innerHTML = erpNote + colors.map(color => `<section class="color-size-stock-group"><h4>${escapeHtml(color)}</h4><div class="color-size-stock-items">${sizes.map(size => {
    const quantity = state.colorSizeStocks[color][size]
    const level = stockLevel(quantity)
    return `<label class="size-stock-item ${level.className}"><span class="size-stock-label"><b>${escapeHtml(size)} 码</b><em class="size-stock-state">${level.label}</em></span><span class="size-stock-input"><input type="number" min="0" step="1" value="${quantity}"${state.erpManaged ? ' disabled' : ''} data-color-size-stock data-stock-color="${escapeHtml(color)}" data-stock-size="${escapeHtml(size)}" aria-label="${escapeHtml(color)} ${escapeHtml(size)} 码库存" /><i class="size-stock-unit">${escapeHtml($('#productForm').elements.unit.value || '件')}</i></span></label>`
  }).join('')}</div></section>`).join('')
  $('#sizeStockEmpty').textContent = colors.length ? '请先填写尺码，例如 S, M, L, XL' : '请先填写颜色和尺码，库存将按颜色分别设置'
  $('#sizeStockEmpty').classList.toggle('is-hidden', colors.length > 0 && sizes.length > 0)
  updateStockTotal()
}

function readSpecialSizePrices() {
  return [...document.querySelectorAll('[data-special-size-price-row]')].map(row => ({
    fromSize: row.querySelector('[data-special-size-price-from]').value,
    toSize: row.querySelector('[data-special-size-price-to]').value,
    price: row.querySelector('[data-special-size-price-value]').value === ''
      ? Number.NaN
      : Number(row.querySelector('[data-special-size-price-value]').value)
  }))
}

function renderSpecialSizePrices(source = state.specialSizePrices) {
  const sizes = [...new Set(splitList($('#productForm').elements.sizes.value))]
  const list = $('#specialSizePriceList')
  const empty = $('#specialSizePriceEmpty')
  if (!sizes.length) {
    list.innerHTML = ''
    empty.textContent = '请先在“颜色与库存”中填写尺码，再添加特殊尺码价格。'
    empty.classList.remove('is-hidden')
    return
  }
  state.specialSizePrices = (Array.isArray(source) ? source : []).map(item => ({
    fromSize: sizes.includes(item.fromSize) ? item.fromSize : sizes[0],
    toSize: sizes.includes(item.toSize) ? item.toSize : (sizes.includes(item.fromSize) ? item.fromSize : sizes[0]),
    price: Number.isFinite(Number(item.price)) ? Number(item.price) : Number($('#productForm').elements.price.value || 0)
  }))
  const optionsFor = selected => sizes.map(size => `<option value="${escapeHtml(size)}" ${size === selected ? 'selected' : ''}>${escapeHtml(size)}</option>`).join('')
  list.innerHTML = state.specialSizePrices.map((item, index) => `
    <div class="special-size-price-row" data-special-size-price-row>
      <label><span>起始尺码</span><select data-special-size-price-from>${optionsFor(item.fromSize)}</select></label>
      <span class="special-size-price-separator">至</span>
      <label><span>结束尺码</span><select data-special-size-price-to>${optionsFor(item.toSize)}</select></label>
      <label><span>区间团购价（元）</span><input type="number" min="0" step="0.01" value="${item.price}" data-special-size-price-value /></label>
      <button type="button" class="special-size-price-remove" data-remove-special-size-price="${index}" aria-label="删除特殊尺码价格">×</button>
    </div>
  `).join('')
  empty.textContent = '当前没有特殊尺码价格，所有尺码均使用默认团购价。'
  empty.classList.toggle('is-hidden', state.specialSizePrices.length > 0)
}

function formPayload(form) {
  return {
    code: form.elements.code.value,
    name: form.elements.name.value,
    subtitle: form.elements.subtitle.value,
    category: form.elements.category.value,
    categories: readProductCategories(),
    displayCategory: form.elements.displayCategory.value,
    badge: form.elements.badge.value,
    price: Number(form.elements.price.value),
    specialSizePrices: readSpecialSizePrices(),
    stock: Number(form.elements.stock.value),
    unit: form.elements.unit.value,
    fabric: form.elements.fabric.value,
    style: form.elements.style.value,
    fit: form.elements.fit.value,
    colors: splitList(form.elements.colors.value),
    colorGalleries: state.colorGalleries,
    sizes: splitList(form.elements.sizes.value),
    sizeStocks: aggregateSizeStocks(),
    colorSizeStocks: readColorSizeStocks(),
    detailText: form.elements.detailText.value,
    sortOrder: Number(form.elements.sortOrder.value),
    status: form.elements.status.value,
    images: state.images,
    posterImage: state.posterImage,
    detailImages: state.detailImages,
    realImages: state.realImages
  }
}

$('#loginForm').addEventListener('submit', async event => {
  event.preventDefault()
  $('#loginMessage').textContent = ''
  try {
    const username = $('#username').value.trim()
    await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password: $('#password').value })
    })
    localStorage.setItem('purunAdminUsername', username)
    $('#password').value = ''
    await loadProducts()
  } catch (error) {
    $('#loginMessage').textContent = error.message
  }
})

$('#logoutButton').addEventListener('click', async () => {
  await api('/api/auth/logout', { method: 'POST', body: '{}' }).catch(() => {})
  showLogin('已退出管理后台')
})

$('#username').value = localStorage.getItem('purunAdminUsername') || ''

function generateSecurePassword(length = 16) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  const values = new Uint32Array(length)
  crypto.getRandomValues(values)
  return [...values].map(value => alphabet[value % alphabet.length]).join('')
}

$('#generateAdminPassword').addEventListener('click', () => {
  const input = $('#newAdminPassword')
  input.type = 'text'
  input.value = generateSecurePassword()
  input.focus()
  input.select()
  $('#accountCreateMessage').textContent = '已生成安全密码，请复制并妥善交给该管理员。'
})

$('#createAdminForm').addEventListener('submit', async event => {
  event.preventDefault()
  const form = event.currentTarget
  const button = form.querySelector('button[type="submit"]')
  button.disabled = true
  $('#accountCreateMessage').textContent = ''
  try {
    const username = $('#newAdminUsername').value.trim()
    const password = $('#newAdminPassword').value
    await api('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    })
    toast(`管理账号 ${username} 已创建`)
    form.reset()
    $('#newAdminPassword').type = 'password'
    await loadAdminUsers()
  } catch (error) {
    $('#accountCreateMessage').textContent = error.message
  } finally {
    button.disabled = false
  }
})

$('#adminUserRows').addEventListener('click', async event => {
  const resetButton = event.target.closest('[data-reset-admin-password]')
  if (resetButton) {
    const id = Number(resetButton.dataset.resetAdminPassword)
    const input = document.querySelector(`[data-admin-password="${id}"]`)
    const password = input.value
    if (!password || !confirm('确定把这个账号的旧密码替换为新密码吗？')) return
    resetButton.disabled = true
    try {
      await api(`/api/admin/users/${id}/password`, {
        method: 'PUT',
        body: JSON.stringify({ password })
      })
      input.value = ''
      toast('管理密码已更新，其他已登录设备将退出')
      await loadAdminUsers()
    } catch (error) {
      toast(error.message)
    } finally {
      resetButton.disabled = false
    }
    return
  }

  const deleteButton = event.target.closest('[data-delete-admin-user]')
  if (!deleteButton) return
  const id = Number(deleteButton.dataset.deleteAdminUser)
  const user = state.adminUsers.find(item => Number(item.id) === id)
  if (!user || !confirm(`确定删除管理账号“${user.username}”吗？删除后该账号会立即无法登录。`)) return
  deleteButton.disabled = true
  try {
    await api(`/api/admin/users/${id}`, { method: 'DELETE', body: '{}' })
    toast(`管理账号 ${user.username} 已删除`)
    await loadAdminUsers()
  } catch (error) {
    toast(error.message)
    deleteButton.disabled = false
  }
})

$('#newProductButton').addEventListener('click', () => openDrawer())
$('#closeDrawerButton').addEventListener('click', closeDrawer)
$('#cancelButton').addEventListener('click', closeDrawer)
$('#drawerBackdrop').addEventListener('click', closeDrawer)
$('#editorDrawer').addEventListener('click', event => {
  const button = event.target.closest('[data-editor-target]')
  if (!button) return
  const section = document.getElementById(button.dataset.editorTarget)
  if (!section) return
  setEditorSectionActive(section.id)
  section.scrollIntoView({ behavior: 'smooth', block: 'start' })
})
let editorScrollFrame = 0
function updateEditorScrollSlider() {
  const scrollArea = $('#editorScrollArea')
  const maximum = Math.max(0, scrollArea.scrollHeight - scrollArea.clientHeight)
  const ratio = maximum ? Math.min(1, Math.max(0, scrollArea.scrollTop / maximum)) : 0
  $('#editorScrollSlider').value = String(Math.round(ratio * 1000))
  $('#editorScrollPercent').value = `${Math.round(ratio * 100)}%`
}

$('#editorScrollArea').addEventListener('scroll', event => {
  if (editorScrollFrame) return
  const scrollArea = event.currentTarget
  editorScrollFrame = requestAnimationFrame(() => {
    editorScrollFrame = 0
    const scrollAreaTop = scrollArea.getBoundingClientRect().top + 70
    const sections = [...document.querySelectorAll('.editor-section[id]')]
    let activeSection = sections[0]?.id || 'editorBasic'
    sections.forEach(section => {
      if (section.getBoundingClientRect().top <= scrollAreaTop) activeSection = section.id
    })
    setEditorSectionActive(activeSection)
    updateEditorScrollSlider()
  })
})
$('#editorScrollSlider').addEventListener('input', event => {
  const scrollArea = $('#editorScrollArea')
  const maximum = Math.max(0, scrollArea.scrollHeight - scrollArea.clientHeight)
  scrollArea.scrollTop = maximum * (Number(event.currentTarget.value) / 1000)
  updateEditorScrollSlider()
})
let productSearchTimer = 0
$('#searchInput').addEventListener('input', () => {
  state.productPage = 1
  clearTimeout(productSearchTimer)
  productSearchTimer = setTimeout(renderProductTable, 120)
})
$('#categoryFilter').addEventListener('change', () => { state.productPage = 1; renderProductTable() })
$('#statusFilter').addEventListener('change', () => { state.productPage = 1; renderProductTable() })
$('#colorImageFilter').addEventListener('change', () => { state.productPage = 1; renderProductTable() })
$('#productPrevious').addEventListener('click', () => {
  state.productPage -= 1
  renderProductTable()
  scrollProductTableToTop()
})
$('#productNext').addEventListener('click', () => {
  state.productPage += 1
  renderProductTable()
  scrollProductTableToTop()
})
$('#productPageSelect').addEventListener('change', event => {
  state.productPage = Number(event.currentTarget.value) || 1
  renderProductTable()
  scrollProductTableToTop()
})
$('#popularCategoryList').addEventListener('click', event => {
  const button = event.target.closest('[data-filter-category]')
  if (!button) return
  $('#categoryFilter').value = button.dataset.filterCategory
  $('#statusFilter').value = 'published'
  state.productPage = 1
  location.hash = '#products'
  showAdminPage('products', { scrollTop: true, renderPage: true })
})
$('#productForm').elements.sizes.addEventListener('input', () => {
  renderSizeStocks()
  renderSpecialSizePrices()
})
$('#productForm').elements.category.addEventListener('change', () => renderProductCategoryChoices())
$('#productForm').elements.unit.addEventListener('input', updateStockTotal)
$('#sizeStockGrid').addEventListener('input', updateStockTotal)
$('#addSpecialSizePriceButton').addEventListener('click', () => {
  const sizes = [...new Set(splitList($('#productForm').elements.sizes.value))]
  if (!sizes.length) {
    toast('请先填写商品尺码')
    document.querySelector('[data-editor-target="editorInventory"]').click()
    return
  }
  state.specialSizePrices = readSpecialSizePrices()
  state.specialSizePrices.push({
    fromSize: sizes[0],
    toSize: sizes[0],
    price: Number($('#productForm').elements.price.value || 0)
  })
  renderSpecialSizePrices()
})
$('#specialSizePriceList').addEventListener('input', () => {
  state.specialSizePrices = readSpecialSizePrices()
})
$('#specialSizePriceList').addEventListener('change', () => {
  state.specialSizePrices = readSpecialSizePrices()
})
$('#specialSizePriceList').addEventListener('click', event => {
  const button = event.target.closest('[data-remove-special-size-price]')
  if (!button) return
  state.specialSizePrices = readSpecialSizePrices()
  state.specialSizePrices.splice(Number(button.dataset.removeSpecialSizePrice), 1)
  renderSpecialSizePrices()
})

$('#latestUnmatchedReportButton').addEventListener('click', async event => {
  await openUnmatchedReport(event.currentTarget)
})
$('#closeUnmatchedReportButton').addEventListener('click', closeUnmatchedReport)
$('#unmatchedReportBackdrop').addEventListener('click', closeUnmatchedReport)
$('#unmatchedReportSearch').addEventListener('input', () => { state.unmatchedReportPage = 1; renderUnmatchedReport() })
$('#unmatchedReportReason').addEventListener('change', () => { state.unmatchedReportPage = 1; renderUnmatchedReport() })
$('#unmatchedReportPrevious').addEventListener('click', () => {
  state.unmatchedReportPage -= 1
  renderUnmatchedReport()
  scrollUnmatchedReportToTop()
})
$('#unmatchedReportNext').addEventListener('click', () => {
  state.unmatchedReportPage += 1
  renderUnmatchedReport()
  scrollUnmatchedReportToTop()
})
$('#unmatchedReportPageSelect').addEventListener('change', event => {
  state.unmatchedReportPage = Number(event.currentTarget.value) || 1
  renderUnmatchedReport()
  scrollUnmatchedReportToTop()
})
$('#latestUnmatchedDownloadButton').addEventListener('click', async event => {
  const button = event.currentTarget
  button.disabled = true
  try {
    await downloadLatestUnmatchedReport()
    toast('未匹配表格已下载')
  } catch (error) {
    toast(error.message)
  } finally {
    button.disabled = false
  }
})

$('#operationPageTabs').addEventListener('click', event => {
  const closeButton = event.target.closest('[data-close-operation-tab]')
  if (closeButton) {
    if (state.editorSessionOpen && closeButton.dataset.closeOperationTab === 'products') closeDrawer()
    closeOperationPageTab(closeButton.dataset.closeOperationTab)
    return
  }
  const tabButton = event.target.closest('[data-operation-tab]')
  if (!tabButton) return
  const pageName = tabButton.dataset.operationTab
  if (adminPageFromHash() === pageName) showAdminPage(pageName)
  else location.hash = `#${pageName}`
})
window.addEventListener('hashchange', () => showAdminPage(adminPageFromHash()))

$('#inventoryMappingRefresh').addEventListener('click', () => loadInventoryMappings())
$('#douyinLoginButton').addEventListener('click', async () => {
  const button = $('#douyinLoginButton')
  button.disabled = true
  button.textContent = '正在打开二维码…'
  try {
    renderDouyinSync((await api('/api/admin/douyin/login', { method: 'POST', body: '{}' })).data)
  } catch (error) {
    toast(error.message)
    loadDouyinSync()
  } finally {
    button.textContent = '扫码登录抖店'
  }
})
// 立即同步: the same sync as at 21:00, started now; the page follows it until it ends.
$('#douyinSyncButton').addEventListener('click', async () => {
  if (!window.confirm(`现在就把抖店「${douyinStatus?.shopName || '普润户外服饰店'}」的库存改成小程序的最新库存吗？\n\n大约需要 5 分钟，同步期间不能扫码登录。`)) return
  const button = $('#douyinSyncButton')
  button.disabled = true
  button.textContent = '正在开始…'
  try {
    renderDouyinSync((await api('/api/admin/douyin/sync', { method: 'POST', body: '{}' })).data)
    toast('已开始同步抖店库存，大约 5 分钟，结果会显示在「最近同步」里')
  } catch (error) {
    toast(error.message)
    loadDouyinSync()
  }
})
// 抖店's 安全验证 and any other step it shows during the QR login are done on the server's page: the buttons send the
// SMS code and submit the code typed here; a click or drag on the picture of the login box is repeated at that spot.
async function douyinLoginAct(payload) {
  try {
    renderDouyinSync((await api('/api/admin/douyin/login/action', { method: 'POST', body: JSON.stringify(payload) })).data)
  } catch (error) {
    toast(error.message)
    loadDouyinSync()
  }
}
document.addEventListener('click', event => {
  const button = event.target.closest('[data-douyin-action]')
  if (!button) return
  const action = button.dataset.douyinAction
  if (action === 'submit-code') douyinLoginAct({ action, code: button.closest('.douyin-verify').querySelector('[data-douyin-code]').value })
  else douyinLoginAct({ action })
  if (action === 'send-code') toast('已让抖店发验证码，请留意店铺登录手机的短信')
})
let douyinPointer = null
const douyinShotSpot = (img, event) => {
  const rect = img.getBoundingClientRect()
  return { x: (event.clientX - rect.left - img.clientLeft) / img.clientWidth, y: (event.clientY - rect.top - img.clientTop) / img.clientHeight }
}
document.addEventListener('pointerdown', event => {
  const img = event.target.closest('img.is-page-shot[data-douyin-shot]')
  if (!img) return
  event.preventDefault()
  douyinPointer = { img, start: douyinShotSpot(img, event), px: event.clientX, py: event.clientY }
})
document.addEventListener('pointerup', event => {
  if (!douyinPointer) return
  const { img, start, px, py } = douyinPointer
  douyinPointer = null
  const end = douyinShotSpot(img, event)
  douyinLoginAct(Math.hypot(event.clientX - px, event.clientY - py) < 6
    ? { action: 'click', x: start.x, y: start.y }
    : { action: 'drag', x: start.x, y: start.y, toX: end.x, toY: end.y })
})
$('#douyinDailyClose').addEventListener('click', closeDouyinDaily)
$('#douyinDailyBackdrop').addEventListener('click', closeDouyinDaily)
$('#douyinDailyLater').addEventListener('click', () => { douyinDailyStore.set(douyinToday()); closeDouyinDaily() })
for (const id of ['#douyinDailyRetry', '#douyinLoginRefresh']) {
  $(id).addEventListener('click', async event => {
    const button = event.currentTarget
    button.disabled = true
    try { await refreshDouyinQr() } finally { button.disabled = false }
  })
}

$('#inventoryMappingSearch').addEventListener('input', () => {
  state.inventoryMappingPage = 1
  renderInventoryMappings()
})
$('#inventoryMappingStatus').addEventListener('change', () => {
  state.inventoryMappingPage = 1
  renderInventoryMappings()
})
$('#inventoryMappingReason').addEventListener('change', () => {
  state.inventoryMappingPage = 1
  renderInventoryMappings()
})
$('#inventoryMappingPrevious').addEventListener('click', () => {
  state.inventoryMappingPage -= 1
  renderInventoryMappings()
  scrollInventoryMappingToTop()
})
$('#inventoryMappingNext').addEventListener('click', () => {
  state.inventoryMappingPage += 1
  renderInventoryMappings()
  scrollInventoryMappingToTop()
})
$('#inventoryMappingPageSelect').addEventListener('change', event => {
  state.inventoryMappingPage = Number(event.currentTarget.value) || 1
  renderInventoryMappings()
  scrollInventoryMappingToTop()
})
$('#inventoryMappingDownload').addEventListener('click', async event => {
  const button = event.currentTarget
  button.disabled = true
  try {
    await downloadLatestUnmatchedReport()
    toast('未匹配表格已下载')
  } catch (error) {
    toast(error.message)
  } finally {
    button.disabled = false
  }
})
$('#inventoryMappingRows').addEventListener('input', event => {
  const input = event.target.closest('.inventory-product-search input')
  if (!input) return
  const row = input.closest('[data-inventory-source]')
  const slot = input.closest('.inventory-product-search').dataset.mappingSlot
  const product = findInventoryMappingProduct(input.value)
  row.querySelector(`.inventory-color-select[data-mapping-slot="${slot}"] select`).innerHTML = inventoryColorOptions(
    product,
    product?.colors?.length === 1 ? product.colors[0] : ''
  )
  renderInventoryProductSearchPopup(input)
})
$('#inventoryMappingRows').addEventListener('focusin', event => {
  const input = event.target.closest('.inventory-product-search input')
  if (input) renderInventoryProductSearchPopup(input)
})
$('#inventoryMappingRows').addEventListener('keydown', event => {
  const input = event.target.closest('.inventory-product-search input')
  if (!input) return
  const popup = $('#inventoryProductSearchPopup')
  const buttons = [...popup.querySelectorAll('[data-inventory-search-product-id]')]
  if (event.key === 'Escape') {
    hideInventoryProductSearchPopup()
    return
  }
  if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key) || popup.classList.contains('is-hidden')) return
  const currentIndex = buttons.findIndex(button => button.classList.contains('is-active'))
  if (event.key === 'Enter') {
    const selected = currentIndex >= 0 ? buttons[currentIndex] : buttons.length === 1 ? buttons[0] : null
    if (selected) {
      event.preventDefault()
      selected.click()
    }
    return
  }
  event.preventDefault()
  const nextIndex = event.key === 'ArrowDown'
    ? Math.min(buttons.length - 1, currentIndex + 1)
    : Math.max(0, currentIndex <= 0 ? 0 : currentIndex - 1)
  buttons.forEach((button, index) => button.classList.toggle('is-active', index === nextIndex))
  buttons[nextIndex]?.scrollIntoView({ block: 'nearest' })
})
$('#inventoryProductSearchPopup').addEventListener('click', event => {
  const button = event.target.closest('[data-inventory-search-product-id]')
  if (!button || !inventoryProductSearchInput) return
  const product = state.inventoryMappingData?.products?.find(item => item.id === Number(button.dataset.inventorySearchProductId))
  if (!product) return
  const input = inventoryProductSearchInput
  const row = input.closest('[data-inventory-source]')
  const slot = input.closest('.inventory-product-search').dataset.mappingSlot
  input.value = productOptionLabel(product)
  row.querySelector(`.inventory-color-select[data-mapping-slot="${slot}"] select`).innerHTML = inventoryColorOptions(
    product,
    product.colors?.length === 1 ? product.colors[0] : ''
  )
  hideInventoryProductSearchPopup()
  input.focus()
})
document.addEventListener('pointerdown', event => {
  if (event.target.closest('#inventoryProductSearchPopup') || event.target.closest('.inventory-product-search input')) return
  hideInventoryProductSearchPopup()
})
window.addEventListener('resize', hideInventoryProductSearchPopup)
window.addEventListener('scroll', event => {
  if (event.target?.closest?.('#inventoryProductSearchPopup')) return
  hideInventoryProductSearchPopup()
}, true)
$('#inventoryMappingRows').addEventListener('click', async event => {
  const button = event.target.closest('[data-mapping-action]')
  if (!button || !state.inventoryMappingData) return
  const row = button.closest('[data-inventory-source]')
  let sourceName = ''
  let sourceInternalCode = ''
  try {
    [sourceName, sourceInternalCode] = JSON.parse(decodeURIComponent(row.dataset.inventorySource))
  } catch {
    toast('无法读取这条来源名称，请刷新后重试')
    return
  }
  const source = state.inventoryMappingData.sources.find(item =>
    item.sourceName === sourceName && item.sourceInternalCode === sourceInternalCode
  )
  if (!source) {
    toast('这条来源名称已变化，请刷新后重试')
    return
  }
  button.disabled = true
  try {
    if (button.dataset.mappingAction === 'save') {
      const mappings = [...row.querySelectorAll('.inventory-product-search')].map((label, index) => {
        const value = label.querySelector('input').value.trim()
        if (!value) return null
        const product = findInventoryMappingProduct(value)
        if (!product) throw new Error(`请从搜索选项中明确选择对应商品 ${index + 1}`)
        const targetColor = row.querySelector(`.inventory-color-select[data-mapping-slot="${index}"] select`).value
        if ((product.colors || []).length > 1 && !targetColor) throw new Error(`对应商品 ${index + 1} 有多个颜色，请选择具体颜色`)
        return { productId: product.id, targetColor, product }
      }).filter(Boolean)
      if (!mappings.length) throw new Error('请至少选择一个要对应的小程序商品')
      if (new Set(mappings.map(mapping => mapping.productId)).size !== mappings.length) throw new Error('两个对应位置不能选择同一个小程序商品')
      const result = await api('/api/admin/inventory/mappings', {
        method: 'PUT',
        body: JSON.stringify({
          sourceName,
          sourceInternalCode,
          mappings: mappings.map(({ productId, targetColor }) => ({ productId, targetColor }))
        })
      })
      source.mappings = result.data.mappings || []
      source.mapping = source.mappings[0] || null
      toast(`已永久记住 ${source.mappings.length} 个商品；下次导入会同时更新`)
    } else {
      if (!confirm(`确定删除“${sourceName}”的库存对应关系吗？`)) return
      await api('/api/admin/inventory/mappings', {
        method: 'DELETE',
        body: JSON.stringify({ sourceName, sourceInternalCode })
      })
      source.mappings = []
      source.mapping = null
      toast('对应关系已删除')
    }
    renderInventoryMappings()
  } catch (error) {
    toast(error.message)
  } finally {
    button.disabled = false
  }
})

$('#mediaSearchInput').addEventListener('input', () => {
  state.mediaPage = 1
  renderMediaProducts()
})
$('#mediaCompletenessFilter').addEventListener('change', () => {
  state.mediaPage = 1
  renderMediaProducts()
})
$('#mediaPrevious').addEventListener('click', () => {
  state.mediaPage -= 1
  renderMediaProducts()
  scrollMediaManagementToTop()
})
$('#mediaNext').addEventListener('click', () => {
  state.mediaPage += 1
  renderMediaProducts()
  scrollMediaManagementToTop()
})
$('#mediaPageSelect').addEventListener('change', event => {
  state.mediaPage = Number(event.currentTarget.value) || 1
  renderMediaProducts()
  scrollMediaManagementToTop()
})
$('#mediaProductGrid').addEventListener('click', event => {
  const button = event.target.closest('[data-media-edit]')
  if (!button) return
  openProductEditor(button.dataset.mediaEdit)
})

$('#issuesList').addEventListener('click', event => {
  const button = event.target.closest('[data-issue-detail]')
  const issue = button && state.issues[Number(button.dataset.issueDetail)]
  if (issue) openIssueDetail(issue)
})

// Issue detail: previews the product the way customers see it in the mini program
// (product page, detail page, real photos, category list) with every missing picture
// shown in its place, so the admin decides per picture whether to re-upload or remove.
const issueFeatureIcons = ['◫', '♨', '⌁', '✓', '★', '品', '服', '定']
const issueScreenNames = { product: '商品页', detail: '详情页', real: '实拍图', list: '分类页', other: '其他' }
// Where to look for a missing picture first, by the field it belongs to.
const issueScreenOrder = {
  posterImage: ['product'],
  colorGalleries: ['product', 'other'],
  images: ['list', 'product', 'detail', 'real', 'other'],
  detailImages: ['detail'],
  realImages: ['real']
}

function issueThumb(path, size = 960) {
  const value = String(path || '')
  if (!value.startsWith('/uploads/')) return value
  return `/api/product-thumbnail?src=${encodeURIComponent(value)}&size=${size}${size >= 960 ? '&fit=width' : ''}`
}

function issueAnchor(field, color, path) {
  return `${field}|${color || ''}|${path}`
}

function issueLocation(entry) {
  if (entry.field === 'posterImage') return '商品页 · 海报'
  if (entry.field === 'images') return entry.position === 1 ? '商品主图 · 第 1 张（列表封面）' : `商品主图 · 第 ${entry.position} 张`
  if (entry.field === 'colorGalleries') {
    const colors = state.issuePreview?.product?.colors
    if (colors && !colors.includes(entry.color)) return `已删除的颜色「${entry.color}」· 第 ${entry.position} 张`
    return `商品页 · ${entry.color} 第 ${entry.position} 张`
  }
  if (entry.field === 'detailImages') return `商品详情页 · 第 ${entry.position} 张`
  if (entry.field === 'realImages') return `实拍图页 · 第 ${entry.position} 张${entry.category ? `（${entry.category}）` : ''}`
  if (entry.field === 'image') return '分类图片'
  if (entry.field === 'storeIcon') return '店铺图标'
  return `首页轮播图 · 第 ${entry.position} 张`
}

function issueIsMissing(path) {
  return Boolean(path) && state.issuePreview.missingPaths.has(path)
}

function issueMissingCount(paths = []) {
  return new Set(paths.filter(issueIsMissing)).size
}

// A picture slot in the preview: the real picture, or a red marker where a missing one sits.
function issueSlot(path, { field, color = '', label, size = 960, className = '' }) {
  if (!issueIsMissing(path)) {
    return `<img class="${className}" src="${escapeHtml(issueThumb(path, size))}" alt="${escapeHtml(label)}" loading="lazy" decoding="async" />`
  }
  return `<label class="mp-missing ${className}" data-issue-anchor="${escapeHtml(issueAnchor(field, color, path))}" data-issue-path="${escapeHtml(path)}">
    <strong>图片文件已丢失</strong>
    <span>${escapeHtml(label)}</span>
    <small>${escapeHtml(path.split('/').pop())}</small>
    <span class="mp-missing-check"><input type="checkbox" data-issue-missing-path="${escapeHtml(path)}" ${state.issueSelection.has(path) ? 'checked' : ''} /> 删除这张</span>
  </label>`
}

function issuePriceForSize(product, size) {
  const sizes = product.sizes || []
  const index = sizes.indexOf(size)
  const range = (product.specialSizePrices || []).find(item => {
    const from = sizes.indexOf(item.fromSize)
    const to = sizes.indexOf(item.toSize)
    return index >= 0 && from >= 0 && to >= from && index >= from && index <= to
  })
  return range ? { price: Number(range.price) || 0, special: true } : { price: Number(product.price) || 0, special: false }
}

function issueMainImage(product) {
  return product.images?.[0] || product.image || ''
}

// The colour's swiper pictures, picked like the mini program does: the colour's own
// pictures, else the first main picture.
function issueColorGallery(product, color) {
  const own = (product.colorGalleries?.[color] || []).filter(Boolean)
  if (!own.length && product.colorImages?.[color]) own.push(product.colorImages[color])
  return own.length ? { paths: own, own: true } : { paths: [issueMainImage(product)].filter(Boolean), own: false }
}

// Real photos as the mini program lists them; without any, it shows the main pictures.
function issueRealPhotos(product) {
  const real = product.realImages || []
  if (real.some(item => item?.url)) {
    return real.map((item, index) => ({ url: item?.url, category: item?.category || '实物展示', field: 'realImages', label: `实拍图 第 ${index + 1} 张` })).filter(photo => photo.url)
  }
  return (product.images || []).filter(Boolean).map((url, index) => ({ url, category: '实物展示', field: 'images', label: `商品主图 第 ${index + 1} 张（未上传实拍图时显示）` }))
}

// Every picture each screen shows; used for the per-screen counts and to find a picture.
function issueScreenPaths(product, issue) {
  const colors = product.colors?.length ? product.colors : ['']
  const details = (product.detailImages || []).filter(Boolean)
  const paths = {
    product: [product.posterImage, ...colors.flatMap(color => issueColorGallery(product, color).paths)].filter(Boolean),
    detail: [issueMainImage(product), ...(details.length ? details : (product.images || []))].filter(Boolean),
    real: issueRealPhotos(product).map(photo => photo.url),
    list: [issueMainImage(product)].filter(Boolean)
  }
  const shown = new Set(Object.values(paths).flat())
  paths.other = [...new Set(issue.missing.map(entry => entry.path).filter(path => !shown.has(path)))]
  return paths
}

function issueNav(title, back = '') {
  return `<div class="mp-nav">${back ? `<button type="button" class="mp-nav-back" data-issue-screen="${back}" aria-label="返回"></button>` : ''}<span>${escapeHtml(title)}</span></div>`
}

function issueSubpageBar() {
  return '<div class="mp-bottom-bar"><span>⌂<br />首页</span><b class="mp-return" data-issue-screen="product">返回商品</b></div>'
}

function issueProductScreen() {
  const { product, color } = state.issuePreview
  const gallery = issueColorGallery(product, color)
  const slides = [...new Set([product.posterImage, ...gallery.paths].filter(Boolean))]
  const slideHtml = slides.map(path => {
    const field = path === product.posterImage ? 'posterImage' : (gallery.own ? 'colorGalleries' : 'images')
    const label = field === 'posterImage' ? '商品海报' : (field === 'colorGalleries' ? `${color} 第 ${gallery.paths.indexOf(path) + 1} 张` : '商品主图 第 1 张')
    return `<div class="mp-slide" data-poster="${field === 'posterImage' ? 1 : 0}">${issueSlot(path, { field, color: field === 'colorGalleries' ? color : '', label })}</div>`
  }).join('')
  const stocks = product.colorSizeStocks?.[color] || product.sizeStocks || {}
  const sizeOptions = (product.sizes || []).map(name => ({ name, stock: Math.max(0, Number(stocks[name]) || 0), ...issuePriceForSize(product, name) }))
  const selectedSize = sizeOptions.find(option => option.stock > 0)
  const stock = sizeOptions.reduce((total, option) => total + option.stock, 0)
  const pill = stock === 0 ? '<span class="mp-pill out">当前颜色暂时缺货</span>' : (stock <= 10 ? `<span class="mp-pill low">当前颜色库存紧张：仅剩 ${stock}</span>` : `<span class="mp-pill">当前颜色现货库存：${stock}</span>`)
  const missingColors = new Set((product.colors || []).filter(name => issueColorGallery(product, name).paths.some(issueIsMissing)))
  const detailCount = (product.detailImages || []).length || (product.images || []).length
  const realCount = (product.realImages || []).length || (product.images || []).length
  const missingOn = screen => issueMissingCount(state.issuePreview.screenPaths[screen])
  const missingNote = screen => (missingOn(screen) ? ` <em class="mp-entry-missing">· 丢失 ${missingOn(screen)} 张</em>` : '')
  const features = (state.settings?.productFeatures || []).map((name, index) => `<span><i>${issueFeatureIcons[index % issueFeatureIcons.length]}</i>${escapeHtml(name)}</span>`).join('')
  return `${issueNav('商品详情', 'list')}
    <div class="mp-scroll">
      <div class="mp-gallery">
        <div class="mp-gallery-track" data-issue-gallery>${slideHtml || '<div class="mp-slide"><p class="mp-empty">暂无商品图片</p></div>'}</div>
        ${slides.length > 1 ? `<div class="mp-gallery-dots">${slides.map((path, index) => `<i class="${index ? '' : 'active'}"></i>`).join('')}</div>` : ''}
        ${slides.length ? `<span class="mp-gallery-download">下载原图</span>
        <span class="mp-gallery-tip">点击高清预览</span>
        <span class="mp-gallery-label" data-issue-gallery-label>${slides[0] === product.posterImage ? '商品海报' : escapeHtml(color || '商品图片')} · 1/${slides.length}</span>` : ''}
      </div>
      <div class="mp-card">
        <div class="mp-summary-top">
          <div><span class="mp-price-symbol">¥</span><span class="mp-price">${escapeHtml(String(selectedSize?.price ?? product.price))}</span>${selectedSize?.special ? '<span class="mp-special">特殊尺码价</span>' : ''}</div>
          <div class="mp-poster-action"><b>▧</b>海报</div>
        </div>
        <div class="mp-title">${escapeHtml(product.name)}</div>
        ${product.subtitle ? `<div class="mp-location"><span>货位</span>${escapeHtml(product.subtitle)}</div>` : ''}
        <div class="mp-inventory">${pill}<small>库存与管理后台同步</small></div>
        ${product.badge && product.badge !== '热销' && product.badge !== '定制' ? `<div class="mp-tag">${escapeHtml(product.badge)}</div>` : ''}
      </div>
      <div class="mp-card">
        <div class="mp-option-label">颜色 <small>已选 ${escapeHtml(color || '—')}</small></div>
        <div class="mp-chips">${(product.colors || []).map(name => `<button type="button" class="mp-chip ${name === color ? 'active' : ''} ${missingColors.has(name) ? 'has-missing' : ''}" data-issue-color="${escapeHtml(name)}">${escapeHtml(name)}</button>`).join('')}</div>
        <div class="mp-option-label">尺码 <small>${selectedSize ? `已选 ${escapeHtml(selectedSize.name)}` : '暂无可选尺码'}</small></div>
        <div class="mp-chips">${sizeOptions.map(option => `<span class="mp-chip ${option === selectedSize ? 'active' : ''} ${option.stock === 0 ? 'disabled' : ''}">${escapeHtml(option.name)}<small>${option.stock === 0 ? '缺货' : `库存 ${option.stock}${option.special ? ` · ¥${option.price}` : ''}`}</small></span>`).join('')}</div>
      </div>
      <div class="mp-card mp-entries">
        <button type="button" class="mp-entry" data-issue-screen="detail"><i class="detail">详</i><span><b>商品详情</b><small>点击后逐张翻看 · ${detailCount} 张${missingNote('detail')}</small></span><em>›</em></button>
        <button type="button" class="mp-entry" data-issue-screen="real"><i class="real">实</i><span><b>实拍图</b><small>按分类逐张翻看 · ${realCount} 张${missingNote('real')}</small></span><em>›</em></button>
      </div>
      <div class="mp-card">
        <div class="mp-info-title">商品信息 <small>PRODUCT INFO</small></div>
        <div class="mp-info"><span><i>品类</i>${escapeHtml(product.displayCategory || product.category || '')}</span><span><i>面料</i>${escapeHtml(product.fabric || '')}</span><span><i>风格</i>${escapeHtml(product.style || '')}</span><span><i>版型</i>${escapeHtml(product.fit || '')}</span></div>
      </div>
      ${features ? `<div class="mp-card mp-features">${features}</div>` : ''}
    </div>
    <div class="mp-bottom-bar"><span>⌂<br />首页</span><b>用这款开始设计 →</b></div>`
}

function issueDetailScreen() {
  const { product } = state.issuePreview
  const hero = issueMainImage(product)
  const ownDetails = (product.detailImages || []).filter(Boolean)
  // Without detail pictures the mini program shows the main pictures here.
  const slides = ownDetails.length
    ? ownDetails.map((path, index) => ({ path, field: 'detailImages', label: `详情图 第 ${index + 1} 张` }))
    : (product.images || []).filter(Boolean).map((path, index) => ({ path, field: 'images', label: `商品主图 第 ${index + 1} 张（未上传详情图时显示）` }))
  return `${issueNav('商品详情', 'product')}
    <div class="mp-scroll">
      <div class="mp-detail-hero ${issueIsMissing(hero) ? 'is-missing' : ''}">
        ${hero ? issueSlot(hero, { field: 'images', label: '商品主图 第 1 张（详情页头图）' }) : ''}
        <div class="mp-detail-actions"><span>点击高清预览</span><span class="mp-download">下载原图</span></div>
        <div class="mp-detail-copy"><small>${escapeHtml(product.code || '')}</small><b>${escapeHtml(product.name)}</b>${product.subtitle ? `<span>货位：${escapeHtml(product.subtitle)}</span>` : ''}</div>
      </div>
      <div class="mp-card mp-detail-intro">
        <div class="mp-heading"><small>PRODUCT STORY</small><b>商品详情</b></div>
        <p>${escapeHtml(product.detailText || '暂无商品详情')}</p>
        <div class="mp-detail-points">
          <span><i>01</i><b>面料品质</b><small>${escapeHtml(product.fabric || '')}</small></span>
          <span><i>02</i><b>适用风格</b><small>${escapeHtml(product.style || '')}</small></span>
          <span><i>03</i><b>团体定制</b><small>支持刺绣与印花</small></span>
        </div>
      </div>
      <div class="mp-heading mp-gallery-heading"><small>DETAIL GALLERY</small><b>详情长图</b></div>
      <div class="mp-detail-gallery">
        ${slides.length
          ? slides.map(slide => `<div class="mp-detail-slide">${issueSlot(slide.path, slide)}${issueIsMissing(slide.path) ? '' : '<span class="mp-download">下载原图</span>'}</div>`).join('')
          : '<p class="mp-empty mp-detail-empty">后台暂未上传详情长图</p>'}
      </div>
      <div class="mp-card mp-detail-spec"><span><i>品类</i>${escapeHtml(product.displayCategory || product.category || '')}</span><span><i>面料</i>${escapeHtml(product.fabric || '')}</span><span><i>可选颜色</i>${(product.colors || []).length} 种</span></div>
    </div>
    ${issueSubpageBar()}`
}

function issueRealScreen() {
  const { product } = state.issuePreview
  const photos = issueRealPhotos(product)
  const categories = ['全部', ...new Set(photos.map(photo => photo.category))]
  const selected = categories.includes(state.issuePreview.realCategory) ? state.issuePreview.realCategory : '全部'
  const shown = selected === '全部' ? photos : photos.filter(photo => photo.category === selected)
  const tabMissing = name => photos.some(photo => (name === '全部' || photo.category === name) && issueIsMissing(photo.url))
  return `${issueNav('实拍图', 'product')}
    <div class="mp-scroll">
      <div class="mp-real-header"><small>REAL PRODUCT PHOTOS</small><b>${escapeHtml(product.name)}</b><span>商品实拍 · 按图片分类查看</span></div>
      <div class="mp-photo-tabs">${categories.map(name => `<button type="button" class="${name === selected ? 'active' : ''} ${tabMissing(name) ? 'has-missing' : ''}" data-issue-real-category="${escapeHtml(name)}">${escapeHtml(name)}</button>`).join('')}</div>
      <div class="mp-photo-meta"><b>${escapeHtml(selected)}</b><span>${shown.length} 张实拍图</span></div>
      ${shown.length
        ? `<div class="mp-photo-grid">${shown.map(photo => `<div class="mp-photo-card">
            ${issueSlot(photo.url, { field: photo.field, label: photo.label, size: 360 })}
            <div class="mp-photo-row"><b>${escapeHtml(photo.category)}</b>${issueIsMissing(photo.url) ? '' : '<span>下载原图</span>'}</div>
            <div class="mp-photo-design"><span>以本图开始设计</span><span>→</span></div>
          </div>`).join('')}</div>`
        : '<p class="mp-empty mp-photo-empty">该分类暂未上传实拍图</p>'}
    </div>
    ${issueSubpageBar()}`
}

function issueListScreen() {
  const { product } = state.issuePreview
  const cover = issueMainImage(product)
  const selected = productCategoryNames(product)[0] || '全部商品'
  const names = ['全部商品', ...state.categories.map(category => category.name)]
  if (!names.includes(selected)) names.push(selected)
  const stock = Number(product.stock) || 0
  const stockLine = stock === 0 ? '<em class="out">暂时缺货</em>' : (stock <= 10 ? `<em class="low">库存紧张 · 仅剩 ${stock}</em>` : `<em>现货 ${stock}</em>`)
  return `${issueNav('商品分类')}
    <div class="mp-category-header">
      <div class="mp-search"><i>⌕</i>${escapeHtml(state.settings?.searchPlaceholder || '搜索款号、品类或面料')}</div>
      <div class="mp-sort"><span class="active">综合</span><span>价格 ↑</span><span>价格 ↓</span><span class="mp-sort-filter">筛选 ⌄</span></div>
    </div>
    <div class="mp-catalog">
      <div class="mp-side-nav">${names.map(name => `<span class="${name === selected ? 'active' : ''}">${escapeHtml(name)}</span>`).join('')}</div>
      <div class="mp-scroll mp-product-list">
        <div class="mp-result-meta"><b>${escapeHtml(selected)}</b></div>
        <div class="mp-list-card" data-issue-screen="product" role="button" tabindex="0" title="打开商品页">
          <div class="mp-list-image">${cover ? issueSlot(cover, { field: 'images', label: '列表封面（商品主图 第 1 张）', size: 360 }) : ''}${product.badge && product.badge !== '热销' && product.badge !== '定制' ? `<i class="mp-mini-badge">${escapeHtml(product.badge)}</i>` : ''}</div>
          <div class="mp-list-info">
            <b>${escapeHtml(product.name)}</b>
            ${product.subtitle ? `<span class="mp-list-location">货位：${escapeHtml(product.subtitle)}</span>` : ''}
            ${product.style || product.displayCategory ? `<span>风格：${escapeHtml(product.style || product.displayCategory)}</span>` : ''}
            <span>面料：${escapeHtml(product.fabric || '')}</span>
            ${stockLine}
            <strong>¥${escapeHtml(String(product.price))}</strong>
          </div>
        </div>
        <p class="mp-list-note">同一分类里的其他商品省略</p>
      </div>
    </div>`
}

// Missing pictures that none of the screens above show: main pictures only offered as
// base pictures in the designer, or pictures of a colour that was deleted.
function issueOtherScreen() {
  const { issue, screenPaths } = state.issuePreview
  const entries = issue.missing.filter((entry, index, list) => screenPaths.other.includes(entry.path) && list.findIndex(item => item.path === entry.path) === index)
  return `${issueNav('其他位置', 'product')}
    <div class="mp-scroll">
      <p class="mp-screen-note">下面的图片不在商品页、详情页、实拍图页和分类列表中显示。商品主图（第 2 张起）只出现在“用这款开始设计”的底图选择里；已删除颜色的图片顾客看不到。</p>
      <div class="mp-thumb-grid">${entries.map(entry => `<figure>${issueSlot(entry.path, { field: entry.field, color: entry.color, label: issueLocation(entry), size: 360 })}<figcaption>${escapeHtml(issueLocation(entry))}</figcaption></figure>`).join('')}</div>
    </div>`
}

const issueScreens = { product: issueProductScreen, detail: issueDetailScreen, real: issueRealScreen, list: issueListScreen, other: issueOtherScreen }

function issueScreenTabs() {
  const { screen, screenPaths } = state.issuePreview
  return Object.keys(issueScreens)
    .filter(key => key !== 'other' || screenPaths.other.length)
    .map(key => {
      const count = issueMissingCount(screenPaths[key])
      return `<button type="button" class="${key === screen ? 'active' : ''}" data-issue-screen="${key}"${count ? ` title="这一页有 ${count} 张图片丢失"` : ''}>${issueScreenNames[key]}${count ? `<em>${count}</em>` : ''}</button>`
    }).join('')
}

function renderIssuePhone() {
  const preview = state.issuePreview
  if (!issueScreens[preview.screen] || (preview.screen === 'other' && !preview.screenPaths.other.length)) preview.screen = 'product'
  const phone = $('#issuePhone')
  // Re-rendering the same screen (e.g. another colour) keeps the scroll position.
  const sameScreen = phone.dataset.screen === preview.screen
  const scrollTop = sameScreen ? phone.querySelector('.mp-scroll')?.scrollTop || 0 : 0
  $('#issueScreenTabs').innerHTML = issueScreenTabs()
  phone.dataset.screen = preview.screen
  phone.innerHTML = `<section class="mp-page" data-issue-page="${preview.screen}">${issueScreens[preview.screen]()}</section>`
  const scroller = phone.querySelector('.mp-scroll')
  if (scroller) scroller.scrollTop = scrollTop
  // Like the mini program, the side nav shows the product's category.
  const sideNav = phone.querySelector('.mp-side-nav')
  const activeCategory = sideNav?.querySelector('.active')
  if (activeCategory) sideNav.scrollTop = activeCategory.offsetTop - (sideNav.clientHeight - activeCategory.offsetHeight) / 2
}

// Keeps the gallery counter ("商品海报 · 1/3") and dots in step while swiping the preview.
function syncIssueGallery(track) {
  const slides = track.querySelectorAll('.mp-slide')
  const index = Math.max(0, Math.min(slides.length - 1, Math.round(track.scrollLeft / Math.max(1, track.clientWidth))))
  const isPoster = slides[index]?.dataset.poster === '1'
  const label = track.parentElement.querySelector('[data-issue-gallery-label]')
  if (label) label.textContent = `${isPoster ? '商品海报' : (state.issuePreview?.color || '商品图片')} · ${index + 1}/${slides.length}`
  track.parentElement.querySelectorAll('.mp-gallery-dots i').forEach((dot, dotIndex) => dot.classList.toggle('active', dotIndex === index))
}

function issueMissingPanel(issue) {
  return `<aside class="issue-missing-panel">
    <h3>丢失的图片 · ${issue.missing.length} 张</h3>
    <p>红框是服务器上已经找不到文件的图片，顾客在小程序里已经看不到它们。勾选的会被删除；取消勾选的会保留在待处理问题中，之后可以重新上传。点击位置可在手机预览中找到它。</p>
    <ul>${issue.missing.map(entry => `<li>
      <label><input type="checkbox" data-issue-missing-path="${escapeHtml(entry.path)}" ${state.issueSelection.has(entry.path) ? 'checked' : ''} /> 删除</label>
      <button type="button" data-issue-locate="${escapeHtml(issueAnchor(entry.field, entry.color, entry.path))}">${escapeHtml(issueLocation(entry))}</button>
      <small>${escapeHtml(entry.path.split('/').pop())}</small>
    </li>`).join('')}</ul>
  </aside>`
}

async function issueStorePreview(issue) {
  if (issue.target === 'category') {
    const category = state.categories.find(item => item.id === issue.id) || { name: issue.name }
    return `${issueNav('首页')}
      <div class="mp-scroll">
        <p class="mp-section-title">热门分类</p>
        <div class="mp-card mp-category-tile">${issueSlot(issue.missing[0].path, { field: 'image', label: `分类图片 · ${category.name}`, size: 360 })}<b>${escapeHtml(category.name)}</b></div>
      </div>`
  }
  const { data: settings } = await api('/api/admin/store-settings')
  const heroes = [...new Set([...(settings.homeHeroImages || []), ...issue.missing.filter(entry => entry.field === 'homeHeroImage').map(entry => entry.path)])]
  const heroField = path => issue.missing.find(entry => entry.path === path && entry.field.startsWith('homeHero'))?.field || 'homeHeroImages'
  return `${issueNav('首页')}
    <div class="mp-scroll">
      <div class="mp-card mp-brand">${settings.storeIcon ? `<div class="mp-brand-icon">${issueSlot(settings.storeIcon, { field: 'storeIcon', label: '店铺图标', size: 360 })}</div>` : ''}<b>${escapeHtml(settings.storeName || '')}</b></div>
      <p class="mp-section-title">首页轮播图</p>
      <div class="mp-hero-track">${heroes.map((path, index) => `<div class="mp-hero-slide">${issueSlot(path, { field: heroField(path), label: `轮播图 第 ${index + 1} 张` })}</div>`).join('')}</div>
    </div>`
}

async function openIssueDetail(issue, { selectAll = true } = {}) {
  state.issueDetail = issue
  state.issueSelection = new Set(selectAll ? issue.missing.map(entry => entry.path) : [])
  $('#issueDetailTitle').textContent = issueTitle(issue)
  $('#issueDetailSummary').textContent = `图片文件已丢失：${issueSummary(issue)}`
  $('#issueDetailFix').textContent = issue.target === 'product' ? '去编辑器重新上传' : (issue.target === 'category' ? '去分类管理重新上传' : '去店铺设置重新上传')
  $('#issueDetailHint').textContent = issue.target === 'product'
    ? '左侧按小程序里的真实页面展示这个商品，可以像在手机上一样点进商品详情、实拍图；红框是服务器上已丢失的图片。还需要的请去重新上传；不需要的勾选后删除，未勾选的会保留在待处理问题中。'
    : '左侧按小程序首页展示这张图片所在的位置，红框是服务器上已丢失的图片。还需要的请去重新上传；不需要的勾选后删除，未勾选的会保留在待处理问题中。'
  $('#issueDetailBody').innerHTML = '<p class="issue-detail-loading">正在读取最新资料…</p>'
  $('#issueDetailModal').classList.remove('is-hidden')
  $('#issueDetailBackdrop').classList.remove('is-hidden')
  updateIssueDetailActions()
  try {
    const product = issue.target === 'product' ? (await api(`/api/admin/products/${Number(issue.id)}`)).data : null
    if (state.issueDetail !== issue) return
    state.issuePreview = { issue, product, missingPaths: new Set(issue.missing.map(entry => entry.path)), color: '', screen: 'product', realCategory: '全部' }
    if (product) {
      state.issuePreview.screenPaths = issueScreenPaths(product, issue)
      // Open on the first colour whose pictures are missing, else on the first colour.
      state.issuePreview.color = (product.colors || []).find(color => issueColorGallery(product, color).paths.some(issueIsMissing)) || product.colors?.[0] || ''
    }
    const preview = product ? '' : `<section class="mp-page">${await issueStorePreview(issue)}</section>`
    if (state.issueDetail !== issue) return
    $('#issueDetailBody').innerHTML = `<div class="issue-preview-layout">
      <div class="issue-phone-column">
        ${product ? '<div class="issue-screen-tabs" id="issueScreenTabs"></div>' : ''}
        <div class="issue-phone" id="issuePhone">${preview}</div>
      </div>
      ${issueMissingPanel(issue)}
    </div>`
    if (product) renderIssuePhone()
  } catch (error) {
    if (state.issueDetail === issue) $('#issueDetailBody').innerHTML = `<p class="issue-detail-loading">读取失败：${escapeHtml(error.message)}</p>`
  }
  updateIssueDetailActions()
}

function closeIssueDetail() {
  state.issueDetail = null
  state.issuePreview = null
  $('#issueDetailModal').classList.add('is-hidden')
  $('#issueDetailBackdrop').classList.add('is-hidden')
}

function selectedIssuePaths() {
  return state.issueDetail ? state.issueDetail.missing.map(entry => entry.path).filter((path, index, list) => state.issueSelection.has(path) && list.indexOf(path) === index) : []
}

function updateIssueDetailActions() {
  const count = selectedIssuePaths().length
  $('#issueDetailRemove').textContent = count ? `删除选中的 ${count} 张丢失图片` : '删除选中的丢失图片'
  $('#issueDetailRemove').disabled = !count
}

// The colour whose swiper shows `path`, preferring the current colour.
function issueColorShowing(product, path, current) {
  const shows = color => issueColorGallery(product, color).paths.includes(path)
  if (path === product.posterImage || shows(current)) return current
  return (product.colors || []).find(shows) ?? current
}

// Scrolls the phone and then the window around it so the picture ends up in the middle.
function revealIssueTarget(target) {
  const offsetToCenter = (container, rect) => rect.top - container.getBoundingClientRect().top - Math.max(0, (container.clientHeight - rect.height) / 2)
  const scroller = target.closest('.mp-scroll')
  if (scroller) scroller.scrollTop += offsetToCenter(scroller, target.getBoundingClientRect())
  const body = $('#issueDetailBody')
  const rect = target.getBoundingClientRect()
  const bodyRect = body.getBoundingClientRect()
  if (rect.top < bodyRect.top || rect.bottom > bodyRect.bottom) body.scrollTop += offsetToCenter(body, rect)
}

// Opens the screen (and colour or photo tab) where the picture sits, then scrolls to it.
function locateIssuePicture(anchor) {
  const preview = state.issuePreview
  if (!preview) return
  const [field, , ...rest] = anchor.split('|')
  const path = rest.join('|')
  const find = () => {
    const slots = [...document.querySelectorAll('#issuePhone [data-issue-anchor]')]
    return slots.find(element => element.dataset.issueAnchor === anchor) || slots.find(element => element.dataset.issuePath === path)
  }
  let target = null
  if (preview.product) {
    const screens = (issueScreenOrder[field] || Object.keys(issueScreens)).filter(key => (preview.screenPaths[key] || []).includes(path))
    for (const screen of screens) {
      preview.screen = screen
      if (screen === 'product') preview.color = issueColorShowing(preview.product, path, preview.color)
      if (screen === 'real') preview.realCategory = '全部'
      renderIssuePhone()
      target = find()
      if (target) break
    }
  } else target = find()
  if (!target) return
  const track = target.closest('[data-issue-gallery]')
  if (track) {
    track.scrollLeft = target.closest('.mp-slide').offsetLeft
    syncIssueGallery(track)
  }
  revealIssueTarget(target)
  // Pictures above it move it down as they load (their height is unknown until then),
  // so load them now and jump again once they have.
  const above = [...(target.closest('.mp-scroll')?.querySelectorAll('img') || [])]
    .filter(img => !img.complete && target.compareDocumentPosition(img) & Node.DOCUMENT_POSITION_PRECEDING)
  if (above.length) {
    above.forEach(img => { img.loading = 'eager' })
    const loaded = above.map(img => new Promise(resolve => { img.addEventListener('load', resolve, { once: true }); img.addEventListener('error', resolve, { once: true }) }))
    Promise.race([Promise.all(loaded), new Promise(resolve => setTimeout(resolve, 4000))]).then(() => {
      if (target.isConnected) revealIssueTarget(target)
    })
  }
  target.classList.remove('is-flash')
  void target.offsetWidth
  target.classList.add('is-flash')
}

$('#issueDetailBody').addEventListener('change', event => {
  const input = event.target.closest('[data-issue-missing-path]')
  if (!input) return
  const path = input.dataset.issueMissingPath
  if (input.checked) state.issueSelection.add(path)
  else state.issueSelection.delete(path)
  // The same file can appear in several places; keep all of its boxes in step.
  document.querySelectorAll('#issueDetailBody [data-issue-missing-path]').forEach(other => {
    if (other.dataset.issueMissingPath === path) other.checked = input.checked
  })
  updateIssueDetailActions()
})
$('#issueDetailBody').addEventListener('click', event => {
  const preview = state.issuePreview
  const locate = event.target.closest('[data-issue-locate]')
  if (locate) {
    locateIssuePicture(locate.dataset.issueLocate)
    return
  }
  // Ticking a missing picture's box must not also act as a tap on the card around it.
  if (!preview?.product || event.target.closest('.mp-missing')) return
  const colorButton = event.target.closest('[data-issue-color]')
  if (colorButton) {
    preview.color = colorButton.dataset.issueColor
    renderIssuePhone()
    // Like the mini program, picking a colour shows that colour's first picture.
    const track = $('#issuePhone [data-issue-gallery]')
    const slide = track?.querySelector('.mp-slide[data-poster="0"]')
    if (slide) {
      track.scrollLeft = slide.offsetLeft
      syncIssueGallery(track)
    }
    return
  }
  const screenButton = event.target.closest('[data-issue-screen]')
  if (screenButton) {
    preview.screen = screenButton.dataset.issueScreen
    renderIssuePhone()
    return
  }
  const photoTab = event.target.closest('[data-issue-real-category]')
  if (photoTab) {
    preview.realCategory = photoTab.dataset.issueRealCategory
    renderIssuePhone()
  }
})
$('#issueDetailBody').addEventListener('scroll', event => {
  if (event.target instanceof Element && event.target.matches('[data-issue-gallery]')) syncIssueGallery(event.target)
}, true)
$('#issueDetailClose').addEventListener('click', closeIssueDetail)
$('#issueDetailBackdrop').addEventListener('click', closeIssueDetail)
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && state.issueDetail) closeIssueDetail()
})
$('#issueDetailFix').addEventListener('click', () => {
  const issue = state.issueDetail
  if (!issue) return
  closeIssueDetail()
  if (issue.target === 'product') openProductEditor(issue.id)
  else location.hash = issue.target === 'category' ? '#categories' : '#settings'
})
$('#issueDetailRemove').addEventListener('click', async () => {
  const issue = state.issueDetail
  const paths = selectedIssuePaths()
  if (!issue || !paths.length) return
  const places = issue.missing.filter(entry => paths.includes(entry.path)).map(entry => `· ${issueLocation(entry)}`)
  if (!confirm(`确定从「${issueTitle(issue)}」删除选中的 ${paths.length} 张丢失图片吗？\n\n${places.slice(0, 12).join('\n')}${places.length > 12 ? `\n…等 ${places.length} 处` : ''}\n\n其他图片不受影响；没有勾选的会继续保留在待处理问题中。`)) return
  $('#issueDetailRemove').disabled = true
  try {
    const { data } = await api('/api/admin/issues/remove-missing', { method: 'POST', body: JSON.stringify({ target: issue.target, id: issue.id, images: paths }) })
    toast(data.removed ? `已删除 ${data.removed} 张丢失的图片` : '这些图片已经处理过了')
    await loadIssues()
    loadProducts()
    const remaining = state.issues.find(item => item.target === issue.target && item.id === issue.id)
    // What is left are the pictures the admin chose to keep, so nothing is pre-selected.
    if (remaining) openIssueDetail(remaining, { selectAll: false })
    else closeIssueDetail()
  } catch (error) {
    toast(error.message)
    updateIssueDetailActions()
  }
})
$('#issuesRefreshButton').addEventListener('click', () => loadIssues({ announce: true }))

// Pictures whose files are missing on the server are outlined in red in the editor,
// so it is clear which ones to delete and upload again.
$('#editorDrawer').addEventListener('error', event => {
  if (event.target.tagName !== 'IMG') return
  const tile = event.target.closest('.image-item, .poster-image-item, .color-gallery-image, .real-image-item')
  if (!tile) return
  tile.classList.add('is-missing')
  const label = tile.querySelector('[data-image-metadata]')
  if (label) label.textContent = '图片文件已丢失，请删除后重新上传'
}, true)

$('#inventoryExcelInput').addEventListener('change', async event => {
  const file = event.target.files[0]
  if (!file) return
  if (state.inventoryImportInProgress || state.uploadInProgress) {
    showImportMessage('已有文件正在处理，请等待完成后再导入。', 'warning')
    event.target.value = ''
    return
  }
  if (!file.name.toLowerCase().endsWith('.xlsx')) {
    showImportMessage('请选择 .xlsx 文件（支持简洁模板或大库统计表）。', 'error')
    event.target.value = ''
    return
  }
  if (!confirm('支持两种格式：①后台简洁模板；②含“商品名称、型号、数量、产地”的大库统计表。\n\n匹配成功的商品会覆盖库存；未匹配到商品的来源行会自动另存为新的 Excel。颜色、尺码、数量等格式错误仍会整批回滚。大库统计表不会修改现有货位。确定继续吗？')) {
    event.target.value = ''
    return
  }
  showImportMessage(`正在读取并校验 ${file.name}…`, 'loading')
  state.inventoryImportInProgress = true
  setFileOperationsBusy(true)
  beginOperationProgress('覆盖导入库存', `${file.name} · ${formatFileSize(file.size)}`)
  try {
    const dataUrl = await fileDataUrl(file, (loaded, total) => {
      const ratio = total > 0 ? loaded / total : 0
      updateOperationProgress(ratio * 8, `正在读取 Excel：${formatFileSize(loaded)} / ${formatFileSize(total)}`, '读取文件')
    })
    const result = await requestJsonWithUploadProgress('/api/admin/inventory/import', { dataUrl, fileName: file.name }, {
      onProgress(loaded, total) {
        const ratio = total > 0 ? loaded / total : 0
        updateOperationProgress(8 + ratio * 82, `正在上传 Excel：${formatFileSize(loaded)} / ${formatFileSize(total)}`)
      },
      onProcessing() {
        showOperationProcessing('文件已上传，服务器正在校验款号、颜色、尺码并覆盖最终库存…')
      }
    })
    const report = result.data.unmatchedReport
    const mappingReview = { pendingSourceCount: result.data.unmatchedSourceCount || 0 }
    const reportFailure = result.data.unmatchedRowsCount && !report ? `；未匹配表生成失败：${result.data.unmatchedReportError || '请重新导入'}` : ''
    if (!result.data.applied) {
      showImportMessage(`没有找到可覆盖的匹配商品，原库存保持不变。${result.data.unmatchedRowsCount || 0} 条未匹配明细已整理。${reportFailure}`, 'warning', report, mappingReview)
    } else if (result.data.format === 'warehouse') {
      showImportMessage(`大库统计表覆盖成功：读取 ${result.data.sourceRows} 行，按颜色和尺码准确匹配 ${result.data.matchedProducts} 个商品；${result.data.unmatchedRowsCount || 0} 条未写入明细已另存。现有货位保持不变。${reportFailure}`, 'success', report, mappingReview)
    } else {
      showImportMessage(`简洁模板覆盖成功：读取 ${result.data.rowsRead} 行，已写入 ${result.data.rowsUpdated} 条最终库存；${result.data.unmatchedRowsCount || 0} 条未匹配商品已另存。${result.data.locationsUpdated} 个商品设置货位，${result.data.locationsCleared} 个商品原货位已清空。${reportFailure}`, 'success', report, mappingReview)
    }
    updateOperationProgress(97, '库存覆盖完成，正在刷新商品和对应关系…', '刷新后台')
    await loadProducts()
    state.inventoryMappingsLoaded = false
    await loadInventoryMappings()
    completeOperationProgress(`库存导入完成：${result.data.unmatchedRowsCount || 0} 条未匹配明细已保留供人工对应。`)
  } catch (error) {
    showImportMessage(`导入失败：${error.message}`, 'error')
    failOperationProgress(error.message)
  } finally {
    state.inventoryImportInProgress = false
    setFileOperationsBusy(false)
    event.target.value = ''
  }
})

async function saveProductPosition(input) {
  const productId = Number(input.dataset.productPosition)
  const categoryId = Number(input.dataset.positionCategoryId) || 0
  const requestedPosition = Number(input.value)

  if (categoryId) {
    const category = state.categories.find(item => item.id === categoryId)
    if (!category) return
    const orderedIds = [...(category.productIds || [])].map(Number)
    const currentIndex = orderedIds.indexOf(productId)
    if (currentIndex < 0) return
    if (!Number.isInteger(requestedPosition) || requestedPosition < 1 || requestedPosition > orderedIds.length) {
      input.value = currentIndex + 1
      toast(`分类内排序位置请输入 1–${orderedIds.length} 的整数`)
      return
    }
    const nextIndex = requestedPosition - 1
    if (nextIndex === currentIndex) return

    const [movedId] = orderedIds.splice(currentIndex, 1)
    orderedIds.splice(nextIndex, 0, movedId)
    const movedProduct = state.products.find(product => product.id === productId)
    input.disabled = true
    try {
      const result = await api(`/api/admin/categories/${categoryId}/products/reorder`, {
        method: 'POST',
        body: JSON.stringify({ ids: orderedIds })
      })
      state.categories = state.categories.map(item => item.id === categoryId ? result.data : item)
      renderProductTable()
      toast(`“${movedProduct?.name || '商品'}”已调整到“${category.name}”第 ${requestedPosition} 位`)
    } catch (error) {
      input.disabled = false
      input.value = currentIndex + 1
      toast(error.message)
    }
    return
  }

  const currentIndex = state.products.findIndex(product => product.id === productId)
  if (currentIndex < 0) return
  if (!Number.isInteger(requestedPosition) || requestedPosition < 1 || requestedPosition > state.products.length) {
    input.value = currentIndex + 1
    toast(`全局排序位置请输入 1–${state.products.length} 的整数`)
    return
  }
  const nextIndex = requestedPosition - 1
  if (nextIndex === currentIndex) return

  const orderedProducts = [...state.products]
  const [movedProduct] = orderedProducts.splice(currentIndex, 1)
  orderedProducts.splice(nextIndex, 0, movedProduct)
  input.disabled = true
  try {
    const result = await api('/api/admin/products/reorder', {
      method: 'POST',
      body: JSON.stringify({ ids: orderedProducts.map(product => product.id) })
    })
    state.products = result.data
    renderSharedAdminData()
    renderProductTable()
    toast(`“${movedProduct.name}”已调整到全部商品第 ${requestedPosition} 位`)
  } catch (error) {
    input.disabled = false
    input.value = currentIndex + 1
    toast(error.message)
  }
}

$('#productRows').addEventListener('change', event => {
  const input = event.target.closest('[data-product-position]')
  if (input) saveProductPosition(input)
})

$('#productRows').addEventListener('keydown', event => {
  if (event.key !== 'Enter' || !event.target.matches('[data-product-position]')) return
  event.preventDefault()
  event.target.blur()
})

$('#productRows').addEventListener('click', async event => {
  const button = event.target.closest('button[data-action]')
  if (!button) return
  const product = state.products.find(item => item.id === Number(button.dataset.id))
  if (!product) return
  if (button.dataset.action === 'edit') openProductEditor(product.id)
  if (button.dataset.action === 'toggle') {
    try {
      await api(`/api/admin/products/${product.id}`, { method: 'PUT', body: JSON.stringify({ status: product.status === 'published' ? 'draft' : 'published' }) })
      toast(product.status === 'published' ? '商品已下架' : '商品已上架')
      await loadProducts()
    } catch (error) { toast(error.message) }
  }
})

$('#imageInput').addEventListener('change', async event => {
  const files = [...event.target.files]
  if (!files.length) return
  $('#formMessage').textContent = '正在上传图片…'
  try {
    state.images.push(...await uploadFiles(files, { title: '上传商品主图', purpose: 'product' }))
    renderImages()
    renderColorGalleries()
    $('#formMessage').textContent = ''
  } catch (error) { $('#formMessage').textContent = error.message }
  event.target.value = ''
})

$('#addMainImageUrl').addEventListener('click', async () => {
  try {
    const url = await importImageUrl($('#mainImageUrl').value, { purpose: 'product' })
    pushUniqueImage(state.images, url)
    $('#mainImageUrl').value = ''
    renderImages()
    renderColorGalleries()
    $('#formMessage').textContent = '主图链接已添加，保存商品后生效。'
  } catch (error) { $('#formMessage').textContent = error.message }
})

$('#posterImageInput').addEventListener('change', async event => {
  const file = event.target.files[0]
  if (!file) return
  $('#formMessage').textContent = '正在上传商品海报…'
  try {
    const [url] = await uploadFiles([file], { title: '上传商品海报', purpose: 'poster' })
    state.posterImage = url
    renderPosterImage()
    $('#formMessage').textContent = '海报已上传，保存商品后同步到小程序。'
  } catch (error) { $('#formMessage').textContent = error.message }
  event.target.value = ''
})

$('#applyPosterImageUrl').addEventListener('click', async () => {
  try {
    state.posterImage = await importImageUrl($('#posterImageUrl').value, { purpose: 'poster' })
    $('#posterImageUrl').value = ''
    renderPosterImage()
    $('#formMessage').textContent = '海报链接已设置，保存商品后生效。'
  } catch (error) { $('#formMessage').textContent = error.message }
})

$('#posterImagePreview').addEventListener('click', event => {
  if (!event.target.closest('#removePosterImageButton')) return
  state.posterImage = ''
  renderPosterImage()
  $('#formMessage').textContent = '海报已移除，保存商品后生效。'
})

$('#detailImageInput').addEventListener('change', async event => {
  const files = [...event.target.files]
  if (!files.length) return
  $('#formMessage').textContent = '正在上传详情图片…'
  try {
    state.detailImages.push(...await uploadFiles(files, { title: '上传商品详情图', purpose: 'detail' }))
    renderDetailImages()
    $('#formMessage').textContent = ''
  } catch (error) { $('#formMessage').textContent = error.message }
  event.target.value = ''
})

$('#addDetailImageUrl').addEventListener('click', async () => {
  try {
    const url = await importImageUrl($('#detailImageUrl').value, { purpose: 'detail' })
    pushUniqueImage(state.detailImages, url)
    $('#detailImageUrl').value = ''
    renderDetailImages()
    $('#formMessage').textContent = '详情图链接已添加，保存商品后生效。'
  } catch (error) { $('#formMessage').textContent = error.message }
})

$('#realImageInput').addEventListener('change', async event => {
  const files = [...event.target.files]
  if (!files.length) return
  $('#formMessage').textContent = '正在上传实拍图…'
  try {
    const urls = await uploadFiles(files, { title: '上传商品实拍图', purpose: 'real' })
    state.realImages.push(...urls.map(url => ({ url, category: '正面实拍' })))
    renderRealImages()
    $('#formMessage').textContent = ''
  } catch (error) { $('#formMessage').textContent = error.message }
  event.target.value = ''
})

$('#addRealImageUrl').addEventListener('click', async () => {
  try {
    const url = await importImageUrl($('#realImageUrl').value, { purpose: 'real' })
    if (!state.realImages.some(item => item.url === url)) {
      state.realImages.push({ url, category: $('#realImageLinkCategory').value || '正面实拍' })
    }
    $('#realImageUrl').value = ''
    renderRealImages()
    $('#formMessage').textContent = '实拍图链接已添加，保存商品后生效。'
  } catch (error) { $('#formMessage').textContent = error.message }
})

$('#storeIconInput').addEventListener('change', async event => {
  const file = event.target.files[0]
  if (!file) return
  $('#settingsMessage').textContent = '正在上传店铺图标…'
  try {
    const [url] = await uploadFiles([file], { title: '上传店铺图标', purpose: 'icon' })
    state.storeIcon = url
    renderStoreIconPreview()
    $('#settingsMessage').textContent = '图标已上传，请点击“保存店铺设置”完成同步。'
  } catch (error) { $('#settingsMessage').textContent = error.message }
  event.target.value = ''
})

$('#applyStoreIconUrl').addEventListener('click', async () => {
  try {
    state.storeIcon = await importImageUrl($('#storeIconUrl').value, { purpose: 'icon' })
    renderStoreIconPreview()
    $('#settingsMessage').textContent = '图标链接已设置，请点击“保存店铺设置”完成同步。'
  } catch (error) { $('#settingsMessage').textContent = error.message }
})

$('#clearStoreIcon').addEventListener('click', () => {
  state.storeIcon = ''
  $('#storeIconUrl').value = ''
  renderStoreIconPreview()
  $('#settingsMessage').textContent = '图标已清除，请点击“保存店铺设置”完成同步。'
})

$('#homeHeroImageInput').addEventListener('change', async event => {
  const files = [...event.target.files]
  if (!files.length) return
  const available = 11 - state.homeHeroImages.length
  if (available <= 0) {
    $('#settingsMessage').textContent = '首页轮播图最多11张，请先删除后再上传。'
    event.target.value = ''
    return
  }
  const acceptedFiles = files.slice(0, available)
  $('#settingsMessage').textContent = `正在上传轮播图片（${acceptedFiles.length}张）…`
  try {
    const urls = await uploadFiles(acceptedFiles, { title: '上传首页轮播图', purpose: 'hero' })
    state.homeHeroImages.push(...urls)
    renderHomeHeroPreview()
    $('#settingsMessage').textContent = files.length > acceptedFiles.length
      ? `已添加${acceptedFiles.length}张，轮播图最多11张；请点击“保存店铺设置”完成同步。`
      : `已添加${acceptedFiles.length}张，请点击“保存店铺设置”完成同步。`
  } catch (error) { $('#settingsMessage').textContent = error.message }
  event.target.value = ''
})

$('#addHomeHeroUrl').addEventListener('click', async () => {
  if (state.homeHeroImages.length >= 11) {
    $('#settingsMessage').textContent = '首页轮播图最多11张，请先删除后再添加。'
    return
  }
  try {
    const url = await importImageUrl($('#homeHeroUrl').value, { purpose: 'hero' })
    pushUniqueImage(state.homeHeroImages, url)
    $('#homeHeroUrl').value = ''
    renderHomeHeroPreview()
    $('#settingsMessage').textContent = '轮播图链接已添加，请点击“保存店铺设置”完成同步。'
  } catch (error) { $('#settingsMessage').textContent = error.message }
})

$('#homeHeroPreview').addEventListener('click', event => {
  const button = event.target.closest('[data-hero-action]')
  if (!button) return
  const index = Number(button.dataset.heroIndex)
  if (button.dataset.heroAction === 'remove') state.homeHeroImages.splice(index, 1)
  if (button.dataset.heroAction === 'previous' && index > 0) [state.homeHeroImages[index - 1], state.homeHeroImages[index]] = [state.homeHeroImages[index], state.homeHeroImages[index - 1]]
  if (button.dataset.heroAction === 'next' && index < state.homeHeroImages.length - 1) [state.homeHeroImages[index + 1], state.homeHeroImages[index]] = [state.homeHeroImages[index], state.homeHeroImages[index + 1]]
  renderHomeHeroPreview()
  $('#settingsMessage').textContent = '轮播图顺序已调整，请点击“保存店铺设置”完成同步。'
})

async function addCategory() {
  const input = $('#newCategoryName')
  const name = input.value.trim()
  if (!name) {
    $('#categoryManagementMessage').textContent = '请先输入新分类名称。'
    input.focus()
    return
  }
  $('#addCategoryButton').disabled = true
  $('#categoryManagementMessage').textContent = '正在添加新分类…'
  try {
    const result = await api('/api/admin/categories', { method: 'POST', body: JSON.stringify({ name }) })
    state.categories.push(result.data)
    input.value = ''
    $('#categoryManagementMessage').textContent = ''
    render()
    toast('新分类已添加，可继续上传图片和调整位置')
  } catch (error) { $('#categoryManagementMessage').textContent = error.message }
  $('#addCategoryButton').disabled = false
}

$('#addCategoryButton').addEventListener('click', addCategory)
$('#newCategoryName').addEventListener('keydown', event => {
  if (event.key === 'Enter') {
    event.preventDefault()
    addCategory()
  }
})

async function saveCategoryPosition(input) {
  const categoryId = Number(input.dataset.categoryPosition)
  const currentIndex = state.categories.findIndex(item => item.id === categoryId)
  const requestedPosition = Number(input.value)
  if (currentIndex < 0) return
  if (!Number.isInteger(requestedPosition) || requestedPosition < 1 || requestedPosition > state.categories.length) {
    input.value = currentIndex + 1
    toast(`大类排序位置请输入 1–${state.categories.length} 的整数`)
    return
  }

  const nextIndex = requestedPosition - 1
  if (nextIndex === currentIndex) return
  const reordered = state.categories.slice()
  const [movedCategory] = reordered.splice(currentIndex, 1)
  reordered.splice(nextIndex, 0, movedCategory)
  input.disabled = true
  $('#categoryManagementMessage').textContent = `正在把“${movedCategory.name}”调整到第 ${requestedPosition} 位…`
  try {
    const result = await api('/api/admin/categories/reorder', {
      method: 'POST',
      body: JSON.stringify({ ids: reordered.map(item => item.id) })
    })
    state.categories = result.data
    $('#categoryManagementMessage').textContent = ''
    render()
    toast(`“${movedCategory.name}”已调整到大类第 ${requestedPosition} 位并同步到小程序`)
  } catch (error) {
    input.disabled = false
    input.value = currentIndex + 1
    $('#categoryManagementMessage').textContent = error.message
    toast(error.message)
  }
}

$('#categoryManagementList').addEventListener('change', async event => {
  const categoryPositionInput = event.target.closest('[data-category-position]')
  if (categoryPositionInput) {
    await saveCategoryPosition(categoryPositionInput)
    return
  }
  const positionInput = event.target.closest('[data-category-product-position]')
  if (!positionInput) return
  const categoryId = Number(positionInput.dataset.categoryProductPosition)
  const productId = Number(positionInput.dataset.productId)
  const category = state.categories.find(item => item.id === categoryId)
  if (!category) return
  const ids = [...(category.productIds || [])]
  const currentIndex = ids.indexOf(productId)
  const nextIndex = Number(positionInput.value) - 1
  if (currentIndex < 0 || !Number.isInteger(nextIndex) || nextIndex < 0 || nextIndex >= ids.length) {
    $('#categoryManagementMessage').textContent = `请输入 1 到 ${ids.length} 之间的位置数字。`
    renderCategoryManagement()
    return
  }
  if (currentIndex === nextIndex) return
  ids.splice(currentIndex, 1)
  ids.splice(nextIndex, 0, productId)
  $('#categoryManagementMessage').textContent = `正在调整“${category.name}”商品位置…`
  try {
    const result = await api(`/api/admin/categories/${categoryId}/products/reorder`, { method: 'POST', body: JSON.stringify({ ids }) })
    state.categories = state.categories.map(item => item.id === categoryId ? result.data : item)
    $('#categoryManagementMessage').textContent = ''
    render()
    toast(`“${category.name}”商品位置已保存`)
  } catch (error) {
    $('#categoryManagementMessage').textContent = error.message
    renderCategoryManagement()
  }
})

$('#categoryManagementList').addEventListener('keydown', event => {
  if (event.key === 'Enter' && event.target.matches('[data-category-position], [data-category-product-position]')) {
    event.preventDefault()
    event.target.blur()
  }
})

$('#categoryManagementList').addEventListener('click', async event => {
  const toggleButton = event.target.closest('[data-category-toggle]')
  if (toggleButton) {
    const id = Number(toggleButton.dataset.categoryToggle)
    state.expandedCategoryId = state.expandedCategoryId === id ? null : id
    renderCategoryManagement()
    if (state.expandedCategoryId) requestAnimationFrame(() => document.querySelector(`[data-category-row="${id}"]`)?.scrollIntoView({ block: 'nearest' }))
    return
  }

  const deleteButton = event.target.closest('[data-category-delete]')
  if (deleteButton) {
    const id = Number(deleteButton.dataset.categoryDelete)
    const category = state.categories.find(item => item.id === id)
    if (!category) return
    const productCount = Number(category.count) || 0
    const confirmed = window.confirm(`确定删除“${category.name}”吗？\n\n${productCount ? `该分类目前有 ${productCount} 款已上架商品。` : '该分类目前没有已上架商品。'}删除分类不会删除商品、库存或图片，只会解除商品与该分类的归属。`)
    if (!confirmed) return
    deleteButton.disabled = true
    $('#categoryManagementMessage').textContent = `正在删除“${category.name}”…`
    try {
      const result = await api(`/api/admin/categories/${id}`, { method: 'DELETE' })
      await loadProducts()
      $('#categoryManagementMessage').textContent = ''
      toast(`“${category.name}”已删除，${result.data.affectedProducts || 0} 款商品已安全解除分类`)
    } catch (error) {
      deleteButton.disabled = false
      $('#categoryManagementMessage').textContent = error.message
    }
    return
  }

  const imageButton = event.target.closest('[data-category-image]')
  if (imageButton) {
    state.categoryImageId = Number(imageButton.dataset.categoryImage)
    $('#categoryImageInput').click()
    return
  }

  const saveButton = event.target.closest('[data-category-save]')
  if (saveButton) {
    const id = Number(saveButton.dataset.categorySave)
    const name = document.querySelector(`[data-category-name="${id}"]`).value.trim()
    const imageValue = document.querySelector(`[data-category-image-url="${id}"]`).value.trim()
    $('#categoryManagementMessage').textContent = '正在保存分类名称和图片…'
    try {
      const image = imageValue ? await importImageUrl(imageValue, { purpose: 'category' }) : ''
      await api(`/api/admin/categories/${id}`, { method: 'PUT', body: JSON.stringify({ name, image }) })
      $('#categoryManagementMessage').textContent = ''
      toast('分类名称和图片已保存，商品分类已同步更新')
      await loadProducts()
    } catch (error) { $('#categoryManagementMessage').textContent = error.message }
    return
  }

  const moveButton = event.target.closest('[data-category-move]')
  if (!moveButton || moveButton.disabled) return
  const id = Number(moveButton.dataset.id)
  const index = state.categories.findIndex(item => item.id === id)
  const nextIndex = moveButton.dataset.categoryMove === 'up' ? index - 1 : index + 1
  if (index < 0 || nextIndex < 0 || nextIndex >= state.categories.length) return
  const reordered = state.categories.slice()
  const [moved] = reordered.splice(index, 1)
  reordered.splice(nextIndex, 0, moved)
  $('#categoryManagementMessage').textContent = '正在调整分类位置…'
  try {
    const result = await api('/api/admin/categories/reorder', { method: 'POST', body: JSON.stringify({ ids: reordered.map(item => item.id) }) })
    state.categories = result.data
    $('#categoryManagementMessage').textContent = ''
    render()
    toast('分类位置已同步到小程序')
  } catch (error) { $('#categoryManagementMessage').textContent = error.message }
})

$('#categoryImageInput').addEventListener('change', async event => {
  const file = event.target.files[0]
  const id = state.categoryImageId
  const category = state.categories.find(item => item.id === id)
  if (!file || !category) return
  $('#categoryManagementMessage').textContent = `正在上传“${category.name}”首页图片…`
  try {
    const [image] = await uploadFiles([file], { title: `上传“${category.name}”分类图片`, purpose: 'category' })
    const result = await api(`/api/admin/categories/${id}`, { method: 'PUT', body: JSON.stringify({ name: category.name, image }) })
    state.categories = state.categories.map(item => item.id === id ? result.data : item)
    $('#categoryManagementMessage').textContent = ''
    render()
    toast('分类首页图片已更新')
  } catch (error) { $('#categoryManagementMessage').textContent = error.message }
  event.target.value = ''
  state.categoryImageId = null
})

$('#storeSettingsForm').elements.storeName.addEventListener('input', () => {
  if (!state.storeIcon) renderStoreIconPreview()
})

$('#storeSettingsForm').addEventListener('submit', async event => {
  event.preventDefault()
  const form = event.currentTarget
  const button = $('#saveSettingsButton')
  button.disabled = true
  $('#settingsMessage').textContent = ''
  try {
    const result = await api('/api/admin/store-settings', {
      method: 'PUT',
      body: JSON.stringify({
        storeName: form.elements.storeName.value,
        storeIcon: state.storeIcon,
        homeHeroImage: state.homeHeroImages[0] || '',
        homeHeroImages: state.homeHeroImages,
        homeEyebrow: form.elements.homeEyebrow.value,
        homeSubtitle: form.elements.homeSubtitle.value,
        searchPlaceholder: form.elements.searchPlaceholder.value,
        heroNote: form.elements.heroNote.value,
        homeHeroImageMode: form.elements.homeHeroImageMode.value,
        categoryTitle: form.elements.categoryTitle.value,
        categorySubtitle: form.elements.categorySubtitle.value,
        categoryMoreText: form.elements.categoryMoreText.value,
        homeServices: splitList(form.elements.homeServices.value),
        profileLayout: form.elements.profileLayout.value,
        profilePageTitle: form.elements.profilePageTitle.value,
        profileTitle: form.elements.profileTitle.value,
        profileSubtitle: form.elements.profileSubtitle.value,
        serviceTitle: form.elements.serviceTitle.value,
        services: splitList(form.elements.services.value),
        profileAboutTitle: form.elements.profileAboutTitle.value,
        productFeatures: splitList(form.elements.productFeatures.value),
        aboutText: form.elements.aboutText.value,
        footerText: form.elements.footerText.value
      })
    })
    state.settings = result.data
    renderAdminBrand(result.data)
    state.storeIcon = result.data.storeIcon || ''
    state.homeHeroImages = Array.isArray(result.data.homeHeroImages) && result.data.homeHeroImages.length
      ? [...result.data.homeHeroImages]
      : (result.data.homeHeroImage ? [result.data.homeHeroImage] : [])
    renderSettingsForm()
    toast('店铺设置已保存并同步到小程序')
  } catch (error) { $('#settingsMessage').textContent = error.message }
  button.disabled = false
})

$('#imageGrid').addEventListener('click', event => {
  const button = event.target.closest('[data-remove-image]')
  if (!button) return
  state.images.splice(Number(button.dataset.removeImage), 1)
  renderImages()
  renderColorGalleries()
})

$('#colorGalleryList').addEventListener('change', async event => {
  const input = event.target.closest('[data-color-gallery-upload]')
  if (!input) return
  const files = [...input.files]
  if (!files.length) return
  const color = input.dataset.colorGalleryUpload
  $('#formMessage').textContent = `正在上传${color}商品图片…`
  input.disabled = true
  try {
    const urls = await uploadFiles(files, { title: `上传“${color}”颜色图片`, purpose: 'product' })
    state.colorGalleries[color] = [...(state.colorGalleries[color] || []), ...urls]
    renderColorGalleries()
    $('#formMessage').textContent = ''
  } catch (error) { $('#formMessage').textContent = error.message }
})

$('#colorGalleryList').addEventListener('click', async event => {
  const linkButton = event.target.closest('[data-color-gallery-link]')
  if (linkButton) {
    const color = linkButton.dataset.colorGalleryLink
    const input = linkButton.closest('.color-gallery-item').querySelector('[data-color-gallery-url]')
    try {
      const url = await importImageUrl(input.value, { purpose: 'product' })
      if (!state.colorGalleries[color]) state.colorGalleries[color] = []
      pushUniqueImage(state.colorGalleries[color], url)
      input.value = ''
      renderColorGalleries()
      $('#formMessage').textContent = `${color}图片链接已添加，保存商品后生效。`
    } catch (error) { $('#formMessage').textContent = error.message }
    return
  }
  const button = event.target.closest('[data-gallery-action]')
  if (!button) return
  const color = button.dataset.galleryColor
  const index = Number(button.dataset.galleryIndex)
  const gallery = [...(state.colorGalleries[color] || [])]
  if (button.dataset.galleryAction === 'remove') gallery.splice(index, 1)
  if (button.dataset.galleryAction === 'previous' && index > 0) [gallery[index - 1], gallery[index]] = [gallery[index], gallery[index - 1]]
  if (button.dataset.galleryAction === 'next' && index < gallery.length - 1) [gallery[index + 1], gallery[index]] = [gallery[index], gallery[index + 1]]
  state.colorGalleries[color] = gallery
  renderColorGalleries()
})

$('#productForm').elements.colors.addEventListener('input', () => {
  renderColorGalleries()
  renderSizeStocks()
})

$('#detailImageGrid').addEventListener('click', event => {
  const button = event.target.closest('[data-detail-image-action]')
  if (!button) return
  const index = Number(button.dataset.detailImageIndex)
  if (!Number.isInteger(index)) return
  if (button.dataset.detailImageAction === 'remove') state.detailImages.splice(index, 1)
  if (button.dataset.detailImageAction === 'previous' && index > 0) [state.detailImages[index - 1], state.detailImages[index]] = [state.detailImages[index], state.detailImages[index - 1]]
  if (button.dataset.detailImageAction === 'next' && index < state.detailImages.length - 1) [state.detailImages[index + 1], state.detailImages[index]] = [state.detailImages[index], state.detailImages[index + 1]]
  renderDetailImages()
})

$('#realImageGrid').addEventListener('click', event => {
  const button = event.target.closest('[data-remove-real-image]')
  if (!button) return
  state.realImages.splice(Number(button.dataset.removeRealImage), 1)
  renderRealImages()
})

$('#realImageGrid').addEventListener('change', event => {
  const select = event.target.closest('[data-real-category]')
  if (!select) return
  state.realImages[Number(select.dataset.realCategory)].category = select.value
})

$('#productForm').addEventListener('submit', async event => {
  event.preventDefault()
  const button = $('#saveButton')
  button.disabled = true
  $('#formMessage').textContent = ''
  try {
    const path = state.editingId ? `/api/admin/products/${state.editingId}` : '/api/admin/products'
    const payload = formPayload(event.currentTarget)
    // Lets the server reject the save if the product changed after this editor opened.
    if (state.editingId && state.editingRevision) payload.expectedRevision = state.editingRevision
    await api(path, { method: state.editingId ? 'PUT' : 'POST', body: JSON.stringify(payload) })
    toast(state.editingId ? '商品信息已更新' : '商品已创建')
    closeDrawer()
    await loadProducts()
  } catch (error) {
    $('#formMessage').textContent = error.message
    if (error.status === 409 && confirm(`${error.message}\n\n点击“确定”重新打开这个商品的最新资料，本次未保存的修改需要重新填写；点击“取消”留在当前页面，可以先记下你的修改。`)) {
      openProductEditor(state.editingId)
    }
  }
  button.disabled = false
})

$('#deleteProductButton').addEventListener('click', async () => {
  if (!state.editingId || !confirm('确定删除这个商品吗？此操作不可撤销。')) return
  try {
    await api(`/api/admin/products/${state.editingId}`, { method: 'DELETE' })
    toast('商品已删除')
    closeDrawer()
    await loadProducts()
  } catch (error) { $('#formMessage').textContent = error.message }
})

window.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !$('#editorDrawer').classList.contains('is-hidden')) closeDrawer()
})

loadPublicBrand()
loadProducts()
