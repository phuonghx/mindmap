// --- BƯỚC QUAN TRỌNG ---
// Dán link CSV đã xuất bản từ Google Sheet của bạn vào đây.
// Xem tệp 'google-sheet-instructions.md' để biết chi tiết.
const GOOGLE_SHEET_CSV_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRcSIVNsvT4b5pALcTnZz9F1r181cH7t1wdvIy2nnw5i18kKWs2AoIiSszro8jHqoQV0eSzYT7SocrX/pub?output=csv';

// 1. Dữ liệu Mindmap (Sẽ được tải từ Google Sheet)
// Dữ liệu cứng đã bị xóa

// 2. Thiết lập kích thước và lề
const width = window.innerWidth;
const height = window.innerHeight;
const margin = { top: 20, right: 120, bottom: 20, left: 120 };

// 3. Thiết lập SVG và nhóm (group)
const svg = d3.select("#mindmap")
    .attr("viewBox", [-width / 2, -height / 2, width, height]); // Căn giữa biểu đồ

const g = svg.append("g");
const loadingText = d3.select("#loading");

// THÊM MỚI: Biến toàn cục cho layout và dữ liệu gốc
let dataRoot;
let currentNode = null; // Biến lưu node đang chỉnh sửa
let isAdding = false; // Biến để phân biệt thêm hay sửa
// SỬA ĐỔI: Tăng khoảng cách dọc (trục x) giữa các node từ 30 lên 40
const tree = d3.tree().nodeSize([40, 250]);
const transitionDuration = 750; // Tốc độ animation
let isDragging = false; // Biến theo dõi trạng thái kéo

// --- HÀM MỚI: Tải và Phân tích Dữ liệu ---
async function fetchAndParseData(url) {
    try {
        if (url === 'PASTE_YOUR_GOOGLE_SHEET_CSV_URL_HERE' || !url) {
            throw new Error("Vui lòng dán link Google Sheet CSV vào biến GOOGLE_SHEET_CSV_URL trong code.");
        }

        // Tải dữ liệu CSV từ URL
        const flatData = await d3.csv(url);

        // Kiểm tra dữ liệu
        if (flatData.length === 0 || !flatData.columns.includes('id') || !flatData.columns.includes('parentId') || !flatData.columns.includes('name')) {
            throw new Error("Dữ liệu CSV không hợp lệ. Cần có cột 'id', 'parentId', và 'name'.");
        }

        // Sử dụng d3.stratify() để biến dữ liệu phẳng (list) thành dạng cây (hierarchy)
        // Nó tự động tìm 'id' và 'parentId'
        const stratifiedData = d3.stratify()
            (flatData);

        // Trả về root hierarchy để D3 sử dụng
        return d3.hierarchy(stratifiedData);

    } catch (error) {
        console.error("Lỗi khi tải hoặc phân tích dữ liệu:", error);
        loadingText.text(`Lỗi: ${error.message}`);
        return null;
    }
}

// --- HÀM MỚI: Hàm vẽ chính ---
// Đã được cấu trúc lại hoàn toàn
async function renderMindmap() {
    // Tải dữ liệu
    dataRoot = await fetchAndParseData(GOOGLE_SHEET_CSV_URL);

    // Nếu tải lỗi, dừng thực thi
    if (!dataRoot) {
        return;
    }

    // Ẩn thông báo loading
    loadingText.remove();

    // Hiển thị thanh điều khiển
    document.getElementById('controls').style.display = 'flex';

    // 4. Thiết lập vị trí ban đầu
    dataRoot.x0 = 0;
    dataRoot.y0 = 0;

    // 5. THÊM MỚI: Thu gọn tất cả các node con ngay từ đầu
    dataRoot.descendants().forEach(d => {
        // Thu gọn tất cả, trừ node con trực tiếp của gốc
        if (d.depth > 0) {
            d._children = d.children;
            d.children = null;
        }
    });

    // 6. THÊM MỚI: Gọi hàm update() lần đầu tiên
    update(dataRoot, dataRoot); // dataRoot là cả source và root

    // 7. Thêm chức năng Zoom và Pan
    const zoom = d3.zoom()
        .scaleExtent([0.1, 3])
        .on("zoom", (event) => {
            g.attr("transform", event.transform);
        });

    svg.call(zoom);

    // Điều chỉnh vị trí ban đầu - căn giữa màn hình
    // Node gốc ở vị trí (0,0) trong hệ tọa độ SVG, cần translate để nó hiện ở giữa màn hình
    svg.call(zoom.transform, d3.zoomIdentity);
}

// --- HÀM MỚI: Hàm Update (Trái tim của tương tác) ---
function update(source, root) {
    const t = d3.transition().duration(transitionDuration);

    // 1. Tính toán layout mới
    const treeNodes = tree(root);
    const nodes = treeNodes.descendants();
    const links = treeNodes.links();

    // 2. Gán ID duy nhất cho mỗi node
    let i = 0;
    nodes.forEach(d => { d.id = d.data.data.id || (d.id = ++i); });

    // 3. Cập nhật các NÚT (Nodes)
    const node = g.selectAll("g.node")
        .data(nodes, d => d.id);

    // 3.1. Node ENTER (Tạo các node mới)
    const nodeEnter = node.enter().append("g")
        .attr("class", d => "node" + ((d.children || d._children) ? "" : " leaf") + (d.depth === 0 ? " root-node" : ""))
        .attr("transform", `translate(${source.y0},${source.x0})`)
        .on("click", toggleChildren)
        .on("mouseenter", function(event, d) { highlightPath(event, d); })
        .on("mouseleave", function(event, d) { unhighlightPath(event, d); })
        .call(d3.drag()
            .on("start", dragStarted)
            .on("drag", dragged)
            .on("end", dragEnded));

    // Thêm vòng tròn (cho lá không có con)
    nodeEnter.filter(d => !(d.children || d._children))
        .append("circle")
        .attr("r", 0); // Bắt đầu từ 0

    // Thêm văn bản
    const textElements = nodeEnter.append("text")
        .attr("dy", "0")
        .attr("x", d => (d.children || d._children) ? 0 : 12)
        .attr("text-anchor", d => (d.children || d._children) ? "middle" : "start")
        .text(d => d.data.data.name)
        .style("opacity", 0); // Bắt đầu từ 0

    // Thêm thẻ (cho cha hoặc lá có con)
    nodeEnter.filter(d => d.children || d._children)
        .insert("rect", "text")
        .attr("ry", 8)
        .attr("rx", 8)
        .attr("width", 0) // Bắt đầu từ 0
        .attr("height", 0); // Bắt đầu từ 0

    // Thêm group cho buttons (chỉ có nút edit)
    const buttonGroup = nodeEnter.append("g")
        .attr("class", "buttons")
        .style("display", "block");

    // Nút edit với SVG icon
    const editBtn = buttonGroup.append("g")
        .attr("class", "edit-btn")
        .style("cursor", "pointer")
        .on("click", openEditMenu);

    editBtn.append("circle")
        .attr("r", 20)
        .attr("fill", "#6c757d")
        .attr("stroke", "#fff")
        .attr("stroke-width", 1);

    // SVG icon cho edit (bút chì)
    editBtn.append("path")
        .attr("d", "M-8,-4 L8,4 M-8,4 L8,-4")
        .attr("stroke", "#fff")
        .attr("stroke-width", 1)
        .attr("stroke-linecap", "round")
        .style("pointer-events", "none");

    // 3.2. Node UPDATE (Cập nhật các node hiện có)
    const nodeUpdate = node.merge(nodeEnter);

    // Cập nhật class dựa trên có con hay không
    nodeUpdate.attr("class", d => "node" + ((d.children || d._children) ? "" : " leaf") + (d.depth === 0 ? " root-node" : ""));

    // Di chuyển node đến vị trí mới
    nodeUpdate.transition(t)
        .attr("transform", d => `translate(${d.y},${d.x})`);

    // Cập nhật màu sắc (để hiển thị trạng thái thu gọn)
    nodeUpdate.select('rect')
        .attr("fill", d => d._children ? "#e9ecef" : getNodePalette(d).light) // Màu xám nếu bị thu gọn
        .attr("stroke", d => getNodePalette(d).base);

    // Cập nhật vòng tròn
    nodeUpdate.select('circle')
        .transition(t)
        .attr("r", 6)
        .attr("fill", d => getNodePalette(d).base);

    // Style font chữ (áp dụng TRƯỚC khi tính bbox)
    nodeUpdate.select("text")
        .style("font-size", d => d.depth === 0 ? "16px" : ((d.children || d._children) ? "13px" : "12px"))
        .style("font-weight", d => d.depth === 0 || (d.children || d._children) ? "600" : "400");

    // Cập nhật text anchor và x position
    nodeUpdate.select('text')
        .attr("x", d => (d.children || d._children) ? 0 : 12)
        .attr("text-anchor", d => (d.children || d._children) ? "middle" : "start");

    // Cập nhật văn bản (set text trước khi tính bbox)
    nodeUpdate.select('text')
        .text(d => d.data.data.name);

    // Cập nhật kích thước thẻ rect (SAU KHI text đã được set)
    nodeUpdate.each(function (d) {
        if (!(d.children || d._children)) return; // Chỉ làm cho node cha hoặc lá có con
        const textElement = d3.select(this).select('text');
        const bbox = textElement.node().getBBox();
        const padding = 12; // Tăng padding để đảm bảo text không tràn

        // Tính toán kích thước với padding
        d.bboxWidth = bbox.width + (padding * 2);
        d.bboxHeight = bbox.height + (padding * 2);

        // Cập nhật rect với kích thước mới
        d3.select(this).select('rect')
            .attr("x", -d.bboxWidth / 2)
            .attr("y", -d.bboxHeight / 2)
            .transition(t)
            .attr("width", d.bboxWidth)
            .attr("height", d.bboxHeight);
    });

    // Transition cho text opacity và fill
    nodeUpdate.select('text')
        .transition(t)
        .style("opacity", 1)
        .attr("fill", d => getNodePalette(d).dark);

    // Cập nhật vị trí buttons
    nodeUpdate.select('.buttons .edit-btn')
        .attr("transform", d => `translate(${(d.children || d._children) ? (d.bboxWidth/2 - 5): 6}, ${(d.children || d._children) ? (-d.bboxHeight/2 + 5) : -6})`);


    // 3.3. Node EXIT (Xóa các node cũ)
    const nodeExit = node.exit().transition(t)
        .attr("transform", `translate(${source.y},${source.x})`)
        .remove();

    nodeExit.select('circle').attr("r", 0);
    nodeExit.select('rect').attr("width", 0).attr("height", 0);
    nodeExit.select('text').style("opacity", 0);

    // 4. Cập nhật các ĐƯỜNG LIÊN KẾT (Links)
    const link = g.selectAll("path.link")
        .data(links, d => d.target.id);

    // 4.1. Link ENTER (Tạo link mới)
    const linkEnter = link.enter().insert("path", "g.node")
        .attr("class", "link")
        .attr("fill", d => getNodePalette(d.source).base)
        .attr("stroke", "none")
        .attr("d", d => {
            const o = { x: source.x0, y: source.y0, bboxWidth: 0 };
            return getLinkPath(o, o, 0, 0); // Vẽ link từ vị trí nguồn
        });

    // 4.2. Link UPDATE (Cập nhật link hiện có)
    link.merge(linkEnter).transition(t)
        .attr("d", d => {
            const sourceWidth = getWidth(d.source.depth);
            const targetWidth = getWidth(d.target.depth);
            return getLinkPath(d.source, d.target, sourceWidth, targetWidth);
        });

    // 4.3. Link EXIT (Xóa link cũ)
    link.exit().transition(t)
        .attr("d", d => {
            const o = { x: source.x, y: source.y, bboxWidth: 0 };
            return getLinkPath(o, o, 0, 0); // Thu link về vị trí nguồn
        })
        .remove();

    // 5. Lưu lại vị trí cũ để làm điểm bắt đầu cho transition tiếp theo
    nodes.forEach(d => {
        d.x0 = d.x;
        d.y0 = d.y;
    });
}

// --- HÀM MỚI: Xử lý click ---
function toggleChildren(event, d) {
    // Ngăn chặn click nếu đang kéo
    if (isDragging) {
        event.stopPropagation();
        return;
    }

    // Chỉ chạy nếu node không phải là gốc (hoặc nếu bạn muốn gốc cũng thu gọn được)
    if (d.depth === 0) return;

    if (d.children) { // Nếu đang mở -> Thu gọn
        d._children = d.children;
        d.children = null;
    } else { // Nếu đang đóng -> Mở ra
        d.children = d._children;
        d._children = null;
    }
    update(d, dataRoot); // Gọi update, 'd' là nguồn (source)
}

// --- HÀM MỚI: Highlight path từ root đến node hiện tại ---
function highlightPath(event, d) {
    // Tìm tất cả node từ root đến node hiện tại
    const pathNodes = [];
    let current = d;
    while (current) {
        pathNodes.push(current);
        current = current.parent;
    }

    // Tạo Set của các ID node trong path để tra cứu nhanh
    const pathNodeIds = new Set(pathNodes.map(n => n.id));

    // Làm mờ tất cả các node và link
    g.selectAll('.node').classed('dimmed', function (node) {
        return !pathNodeIds.has(node.id);
    });

    g.selectAll('.link').classed('dimmed', function (link) {
        // Link được highlight nếu cả source và target đều trong path
        return !(pathNodeIds.has(link.source.id) && pathNodeIds.has(link.target.id));
    });

    // Highlight các node trong path
    g.selectAll('.node').classed('highlighted', function (node) {
        return pathNodeIds.has(node.id);
    });

    // Highlight các link trong path với animation
    g.selectAll('.link').classed('highlighted', function (link) {
        return pathNodeIds.has(link.source.id) && pathNodeIds.has(link.target.id);
    }).classed('animated', function (link) {
        return pathNodeIds.has(link.source.id) && pathNodeIds.has(link.target.id);
    }).attr('stroke', function (link) {
        // Set stroke color cho animation
        if (pathNodeIds.has(link.source.id) && pathNodeIds.has(link.target.id)) {
            return getNodePalette(link.source).base;
        }
        return 'none';
    });
}

// --- HÀM MỚI: Bỏ highlight ---
function unhighlightPath(event, d) {
    if (event.relatedTarget && event.currentTarget.contains(event.relatedTarget)) return;
    // Xóa tất cả các class highlight và dimmed
    g.selectAll('.node').classed('dimmed', false).classed('highlighted', false);
    g.selectAll('.link').classed('dimmed', false).classed('highlighted', false).classed('animated', false);
}

// --- HÀM MỚI: Mở menu chỉnh sửa ---
function openEditMenu(event, d) {
    event.stopPropagation();
    currentNode = d;
    isAdding = false; // Reset flag
    document.getElementById('edit-node-popup').style.display = 'flex';
    // Reset về trạng thái ban đầu
    document.getElementById('action-buttons').style.display = 'flex';
    document.getElementById('edit-section').style.display = 'none';
    document.getElementById('delete-section').style.display = 'none';
}

// --- HÀM MỚI: Xóa node ---
function removeNode(event, d) {
    event.stopPropagation();
    if (d.depth === 0) return; // Không xóa root

    // Xóa khỏi parent
    const parent = d.parent;
    if (parent) {
        if (parent.children) {
            parent.children = parent.children.filter(child => child !== d);
        }
        if (parent._children) {
            parent._children = parent._children.filter(child => child !== d);
        }
    }

    // Cập nhật layout
    update(parent || dataRoot, dataRoot);
}

// --- HÀM MỚI: Xử lý drag ---
function dragStarted(event, d) {
    isDragging = true;
    d3.select(this).classed('dragging', true).raise();

    // Lưu vị trí ban đầu của node (trong SVG coordinates)
    d.dragStartX = d.x;
    d.dragStartY = d.y;

    // Lấy current transform của SVG
    const gTransform = d3.zoomTransform(svg.node());

    // Lấy vị trí chuột thực tế từ sourceEvent (pageX, pageY)
    // SVG viewBox có tâm ở (0,0), còn viewport ở (width/2, height/2)
    const svgRect = svg.node().getBoundingClientRect();
    const mousePageX = event.sourceEvent.pageX;
    const mousePageY = event.sourceEvent.pageY;
    const mouseViewX = mousePageX - svgRect.left;
    const mouseViewY = mousePageY - svgRect.top;

    // Convert viewport coordinates sang SVG coordinates
    const svgMouseX = (mouseViewX - width / 2 - gTransform.x) / gTransform.k;
    const svgMouseY = (mouseViewY - height / 2 - gTransform.y) / gTransform.k;
    d.dragMouseStartSvgX = svgMouseX;
    d.dragMouseStartSvgY = svgMouseY;
}

function dragged(event, d) {
    // Lấy current transform
    const gTransform = d3.zoomTransform(svg.node());

    // Lấy vị trí chuột thực tế từ sourceEvent (pageX, pageY)
    const svgRect = svg.node().getBoundingClientRect();
    const mousePageX = event.sourceEvent.pageX;
    const mousePageY = event.sourceEvent.pageY;
    const mouseViewX = mousePageX - svgRect.left;
    const mouseViewY = mousePageY - svgRect.top;

    // Convert viewport coordinates sang SVG coordinates
    const svgMouseX = (mouseViewX - width / 2 - gTransform.x) / gTransform.k;
    const svgMouseY = (mouseViewY - height / 2 - gTransform.y) / gTransform.k;

    // Tính offset trong SVG space (hiện tại - bắt đầu)
    const svgOffsetX = svgMouseX - d.dragMouseStartSvgX;
    const svgOffsetY = svgMouseY - d.dragMouseStartSvgY;

    // Áp dụng offset vào vị trí ban đầu
    d.x = d.dragStartX + svgOffsetY;  // Swap: offsetY áp dụng vào x (chiều dọc)
    d.y = d.dragStartY + svgOffsetX;  // Swap: offsetX áp dụng vào y (chiều ngang)

    // Transform với vị trí mới
    d3.select(this).attr('transform', `translate(${d.y},${d.x})`);

    // Cập nhật tất cả links liên quan
    g.selectAll('.link').each(function (link) {
        if (link.source.id === d.id || link.target.id === d.id) {
            // Tạo object với đầy đủ thông tin cho getLinkPath
            const source = {
                x: link.source.x,
                y: link.source.y,
                bboxWidth: link.source.bboxWidth || 0
            };

            const target = {
                x: link.target.x,
                y: link.target.y,
                bboxWidth: link.target.bboxWidth || 0,
                data: link.target.data
            };

            // Override với vị trí mới nếu là node đang kéo
            if (link.source.id === d.id) {
                source.x = d.x;
                source.y = d.y;
            }
            if (link.target.id === d.id) {
                target.x = d.x;
                target.y = d.y;
            }

            const sourceWidth = getWidth(link.source.depth);
            const targetWidth = getWidth(link.target.depth);

            d3.select(this).attr('d', getLinkPath(source, target, sourceWidth, targetWidth));
        }
    });
}

function dragEnded(event, d) {
    d3.select(this).classed('dragging', false);
    isDragging = false;

    // Lưu vị trí mới
    d.x0 = d.x;
    d.y0 = d.y;

    // Xóa thông tin drag
    delete d.dragStartX;
    delete d.dragStartY;

    // Cập nhật lại layout cho các node con (auto-align)
    if (d.children || d._children) {
        repositionChildren(d);
    }

    // Cập nhật lại toàn bộ để align children
    updateAfterDrag();
}

// --- HÀM MỚI: Tính toán lại vị trí các node con ---
function repositionChildren(node) {
    if (!node.children) return;

    // Tính toán lại layout cho các node con
    const descendants = node.descendants().slice(1); // Bỏ node hiện tại
    descendants.forEach(desc => {
        // Giữ khoảng cách tương đối so với cha
        const parent = desc.parent;
        if (parent) {
            const offsetY = 250; // Khoảng cách ngang giữa các level
            desc.y = parent.y + offsetY;
        }
    });
}

// --- HÀM MỚI: Cập nhật sau khi kéo ---
function updateAfterDrag() {
    const t = d3.transition().duration(300);

    // Cập nhật vị trí các node
    g.selectAll('.node')
        .transition(t)
        .attr('transform', d => `translate(${d.y},${d.x})`);

    // Cập nhật các link
    g.selectAll('.link')
        .transition(t)
        .attr('d', link => {
            const sourceWidth = getWidth(link.source.depth);
            const targetWidth = getWidth(link.target.depth);
            return getLinkPath(link.source, link.target, sourceWidth, targetWidth);
        });
}

// --- HÀM MỚI: Hàm vẽ đường link (Tách ra) ---
function getLinkPath(source, target, sourceWidth, targetWidth) {
    const sourceX = source.y + (source.bboxWidth / 2);
    const sourceY = source.x;

    let targetX, targetY;
    targetY = target.x;

    // SỬA LỖI: Thêm `target.data &&` để kiểm tra `target.data`
    // có tồn tại không. Điều này ngăn lỗi khi
    // các node "giả" (o) được dùng trong hiệu ứng enter/exit.
    if (target.data && (target.children || target._children)) { // Nếu target là node cha hoặc lá có con
        targetX = target.y - 8;
    } else { // Nếu target là node lá không có con
        targetX = target.y - 6;
    }

    const midX = (sourceX + targetX) / 2;

    const M_top = `M ${sourceX} ${sourceY - sourceWidth / 2}`;
    const C_top = `C ${midX} ${sourceY - sourceWidth / 2}, ${midX} ${targetY - targetWidth / 2}, ${targetX} ${targetY - targetWidth / 2}`;
    const L_bottom = `L ${targetX} ${targetY + targetWidth / 2}`;
    const C_bottom = `C ${midX} ${targetY + targetWidth / 2}, ${midX} ${sourceY + sourceWidth / 2}, ${sourceX} ${sourceY + sourceWidth / 2}`;

    return `${M_top} ${C_top} ${L_bottom} ${C_bottom} Z`;
}

// --- HÀM MỚI: Lấy độ rộng link (Tách ra) ---
function getWidth(depth) {
    const maxWidth = 16;
    const minWidth = 2;
    const step = 4;
    return Math.max(minWidth, maxWidth - depth * step);
};

// --- HÀM CŨ: Lấy màu (Giữ nguyên) ---
function getNodePalette(d) {
    if (d.depth === 0) return rootPalette;
    let ancestor = d;
    while (ancestor.parent && ancestor.depth > 1) {
        ancestor = ancestor.parent;
    }
    const index = ancestor.parent.children.indexOf(ancestor);
    return branchPalettes[index % branchPalettes.length];
}

const branchPalettes = [
    { base: "#f76707", light: "#fff4e6", dark: "#d9480f" },
    { base: "#1c7ed6", light: "#d0ebff", dark: "#1971c2" },
    { base: "#37b24d", light: "#d3f9d8", dark: "#2b8a3e" },
    { base: "#ae3ec9", light: "#f8d0fc", dark: "#862e9c" },
    { base: "#f08c00", light: "#fff9db", dark: "#c17100" }
];
const rootPalette = { base: "#4c6ef5", light: "#dbe4ff", dark: "#364fc7" }; // Sửa màu gốc 1 chút

// --- CÁC HÀM ĐIỀU KHIỂN ---

// Thu gọn tất cả các node
function collapseAll() {
    dataRoot.descendants().forEach(d => {
        if (d.depth > 0) {
            d._children = d.children;
            d.children = null;
        }
    });
    update(dataRoot, dataRoot);
}

// Mở rộng tất cả các node
function expandAll() {
    dataRoot.descendants().forEach(d => {
        if (d._children) {
            d.children = d._children;
            d._children = null;
        }
    });
    update(dataRoot, dataRoot);
}

// Xuất ra file ảnh PNG
function exportImage() {
    try {
        // LƯU Ý: Lưu lại transform hiện tại và reset để tính toán
        const gTransform = g.attr("transform");
        g.attr("transform", "");

        // TÍNH TOÁN BOUNDING BOX từ các node HIỆN TẠI trên màn hình
        const allNodes = g.selectAll('.node').nodes();
        if (allNodes.length === 0) {
            alert('Không có dữ liệu để xuất.');
            g.attr("transform", gTransform); // Khôi phục transform
            return;
        }

        let minX = Infinity, maxX = -Infinity;
        let minY = Infinity, maxY = -Infinity;

        allNodes.forEach(nodeElem => {
            const bbox = nodeElem.getBBox();
            const transform = nodeElem.getAttribute('transform');
            const match = transform.match(/translate\(([^,]+),([^)]+)\)/);

            if (match) {
                const x = parseFloat(match[1]);
                const y = parseFloat(match[2]);

                minX = Math.min(minX, x + bbox.x);
                maxX = Math.max(maxX, x + bbox.x + bbox.width);
                minY = Math.min(minY, y + bbox.y);
                maxY = Math.max(maxY, y + bbox.y + bbox.height);
            }
        });

        // LƯU Ý: Khôi phục lại transform ngay sau khi tính toán xong
        g.attr("transform", gTransform);

        const padding = 50;
        const exportWidth = (maxX - minX) + padding * 2;
        const exportHeight = (maxY - minY) + padding * 2;

        // Tạo SVG mới hoàn toàn thay vì clone
        const svgExport = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svgExport.setAttribute('width', exportWidth);
        svgExport.setAttribute('height', exportHeight);
        svgExport.setAttribute('viewBox', `${minX - padding} ${minY - padding} ${exportWidth} ${exportHeight}`);
        svgExport.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

        // 1. Thêm background
        const bgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        bgRect.setAttribute('width', '100%');
        bgRect.setAttribute('height', '100%');
        bgRect.setAttribute('fill', '#f8f9fa');
        svgExport.appendChild(bgRect);

        // 2. Nhúng CSS và font
        const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
        const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
        style.textContent = `
                    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap');
                    
                    .link {
                        opacity: 0.6;
                    }
                    .node circle {
                        stroke: #fff;
                        stroke-width: 1.5px;
                    }
                    .node rect {
                        stroke-width: 1.5px;
                    }
                    .node text {
                        font-family: 'Inter', sans-serif;
                        paint-order: unset;
                        stroke: none;
                        dominant-baseline: middle;
                    }
                `;
        defs.appendChild(style);
        svgExport.appendChild(defs);

        // 3. Clone group chính và copy tất cả attributes + styles
        const gClone = g.node().cloneNode(true);

        // LƯU Ý: Xóa transform trên gClone để nó hiển thị đúng trong SVG mới
        gClone.setAttribute("transform", "");

        // Loại bỏ class tương tác
        gClone.querySelectorAll('.dimmed, .highlighted, .animated, .dragging').forEach(el => {
            el.classList.remove('dimmed', 'highlighted', 'animated', 'dragging');
        });

        svgExport.appendChild(gClone);

        // 4. Scale để chất lượng cao hơn
        const scale = 3;
        const canvasWidth = exportWidth * scale;
        const canvasHeight = exportHeight * scale;

        const canvas = document.createElement('canvas');
        canvas.width = canvasWidth;
        canvas.height = canvasHeight;
        const ctx = canvas.getContext('2d');

        // Vẽ background trên canvas
        ctx.fillStyle = '#f8f9fa';
        ctx.fillRect(0, 0, canvasWidth, canvasHeight);

        // Serialize SVG
        const svgString = new XMLSerializer().serializeToString(svgExport);

        // Tạo blob URL
        const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(svgBlob);

        const img = new Image();
        img.onload = function () {
            ctx.drawImage(img, 0, 0, canvasWidth, canvasHeight);
            URL.revokeObjectURL(url);

            // Tải file với chất lượng cao
            canvas.toBlob(blob => {
                if (blob) {
                    const link = document.createElement('a');
                    link.href = URL.createObjectURL(blob);
                    link.download = 'mindmap_' + new Date().getTime() + '.png';
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                    URL.revokeObjectURL(link.href);
                } else {
                    alert('Lỗi: Không thể tạo blob từ canvas.');
                }
            }, 'image/png', 1.0);
        };

        img.onerror = () => {
            alert('Lỗi khi render SVG. Vui lòng thử lại.');
            URL.revokeObjectURL(url);
        };

        img.src = url;

    } catch (err) {
        alert('Lỗi: ' + err.message);
    }
}

// Xuất ra file PDF (sử dụng thư viện jsPDF)
async function exportPDF() {
    try {
        // LƯU Ý: Lưu lại transform hiện tại và reset để tính toán
        const gTransform = g.attr("transform");
        g.attr("transform", "");

        // Kiểm tra xem jsPDF đã được tải chưa
        if (typeof window.jspdf === 'undefined') {
            const script = document.createElement('script');
            script.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
            document.head.appendChild(script);

            await new Promise((resolve, reject) => {
                script.onload = resolve;
                script.onerror = reject;
            });
        }

        // TÍNH TOÁN BOUNDING BOX từ các node HIỆN TẠI
        const allNodes = g.selectAll('.node').nodes();
        if (allNodes.length === 0) {
            alert('Không có dữ liệu để xuất.');
            g.attr("transform", gTransform); // Khôi phục transform
            return;
        }

        let minX = Infinity, maxX = -Infinity;
        let minY = Infinity, maxY = -Infinity;

        allNodes.forEach(nodeElem => {
            const bbox = nodeElem.getBBox();
            const transform = nodeElem.getAttribute('transform');
            const match = transform.match(/translate\(([^,]+),([^)]+)\)/);

            if (match) {
                const x = parseFloat(match[1]);
                const y = parseFloat(match[2]);

                minX = Math.min(minX, x + bbox.x);
                maxX = Math.max(maxX, x + bbox.x + bbox.width);
                minY = Math.min(minY, y + bbox.y);
                maxY = Math.max(maxY, y + bbox.y + bbox.height);
            }
        });

        // LƯU Ý: Khôi phục lại transform ngay sau khi tính toán xong
        g.attr("transform", gTransform);

        const padding = 50;
        const exportWidth = (maxX - minX) + padding * 2;
        const exportHeight = (maxY - minY) + padding * 2;

        // Tạo SVG mới hoàn toàn (giống exportImage)
        const svgExport = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svgExport.setAttribute('width', exportWidth);
        svgExport.setAttribute('height', exportHeight);
        svgExport.setAttribute('viewBox', `${minX - padding} ${minY - padding} ${exportWidth} ${exportHeight}`);
        svgExport.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

        // 1. Thêm background
        const bgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        bgRect.setAttribute('width', '100%');
        bgRect.setAttribute('height', '100%');
        bgRect.setAttribute('fill', '#f8f9fa');
        svgExport.appendChild(bgRect);

        // 2. Nhúng CSS và font
        const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
        const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
        style.textContent = `
                    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap');
                    
                    .link {
                        opacity: 0.6;
                    }
                    .node circle {
                        stroke: #fff;
                        stroke-width: 1.5px;
                    }
                    .node rect {
                        stroke-width: 1.5px;
                    }
                    .node text {
                        font-family: 'Inter', sans-serif;
                        paint-order: unset;
                        stroke: none;
                        dominant-baseline: middle;
                    }
                `;
        defs.appendChild(style);
        svgExport.appendChild(defs);

        // 3. Clone group chính và copy styles
        const gClone = g.node().cloneNode(true);

        // LƯU Ý: Xóa transform trên gClone để nó hiển thị đúng trong SVG mới
        gClone.setAttribute("transform", "");

        gClone.querySelectorAll('.dimmed, .highlighted, .animated, .dragging').forEach(el => {
            el.classList.remove('dimmed', 'highlighted', 'animated', 'dragging');
        });

        svgExport.appendChild(gClone);

        // 4. Tạo canvas với scale cao
        const scale = 2;
        const canvasWidth = exportWidth * scale;
        const canvasHeight = exportHeight * scale;

        const canvas = document.createElement('canvas');
        canvas.width = canvasWidth;
        canvas.height = canvasHeight;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#f8f9fa';
        ctx.fillRect(0, 0, canvasWidth, canvasHeight);

        // Serialize SVG
        const svgString = new XMLSerializer().serializeToString(svgExport);

        const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(svgBlob);

        const img = new Image();
        img.onload = function () {
            ctx.drawImage(img, 0, 0, canvasWidth, canvasHeight);
            URL.revokeObjectURL(url);

            // Chuyển canvas sang PDF
            const imgData = canvas.toDataURL('image/png', 1.0);
            const { jsPDF } = window.jspdf;

            // Tạo PDF với kích thước chính xác
            const pdf = new jsPDF({
                orientation: exportWidth > exportHeight ? 'landscape' : 'portrait',
                unit: 'px',
                format: [exportWidth, exportHeight],
                compress: true
            });

            pdf.addImage(imgData, 'PNG', 0, 0, exportWidth, exportHeight, undefined, 'FAST');
            pdf.save('mindmap_' + new Date().getTime() + '.pdf');
        };

        img.onerror = () => {
            alert('Lỗi khi render SVG. Vui lòng thử lại.');
            URL.revokeObjectURL(url);
        };

        img.src = url;

    } catch (err) {
        alert('Lỗi: ' + err.message);
    }
}

// --- CHẠY HÀM CHÍNH ---
renderMindmap();

// --- EVENT LISTENERS CHO POPUP ---
document.getElementById('edit-btn').addEventListener('click', () => {
    isAdding = false;
    document.getElementById('action-buttons').style.display = 'none';
    document.getElementById('edit-section').style.display = 'block';
    document.getElementById('node-name-input').value = currentNode.data.data.name;
});

document.getElementById('add-btn').addEventListener('click', () => {
    isAdding = true;
    document.getElementById('action-buttons').style.display = 'none';
    document.getElementById('edit-section').style.display = 'block';
    document.getElementById('node-name-input').value = '';
    document.getElementById('node-name-input').placeholder = 'Nhập tên cho node con mới';
});

document.getElementById('delete-btn').addEventListener('click', () => {
    document.getElementById('action-buttons').style.display = 'none';
    document.getElementById('delete-section').style.display = 'block';
});

document.getElementById('update-btn').addEventListener('click', () => {
    const name = document.getElementById('node-name-input').value.trim();
    if (!name) return;

    if (isAdding) {
        // Mở rộng tất cả các node con đã bị thu gọn
        if (currentNode._children) {
            if (!currentNode.children) {
                currentNode.children = [];
            }
            currentNode.children = currentNode.children.concat(currentNode._children);
            currentNode._children = null;
        }

        // Thêm node con
        const newNode = {
            data: {
                data: {
                    id: Date.now().toString(),
                    name: name,
                    parentId: currentNode.data.data.id
                }
            },
            children: null,
            _children: null,
            depth: currentNode.depth + 1,
            parent: currentNode
        };

        if (!currentNode.children) {
            currentNode.children = [];
        }
        currentNode.children.push(newNode);
        update(currentNode, dataRoot);
    } else {
        // Sửa tên
        currentNode.data.data.name = name;
        update(currentNode, dataRoot);
    }

    // Đóng popup
    document.getElementById('edit-node-popup').style.display = 'none';
    document.getElementById('node-name-input').value = '';
    currentNode = null;
    isAdding = false;
});

document.getElementById('confirm-delete-btn').addEventListener('click', () => {
    if (currentNode && currentNode.parent) {
        const parent = currentNode.parent;
        if (parent.children) {
            parent.children = parent.children.filter(child => child !== currentNode);
        }
        if (parent._children) {
            parent._children = parent._children.filter(child => child !== currentNode);
        }
        update(dataRoot, dataRoot);
    }
    document.getElementById('edit-node-popup').style.display = 'none';
    document.getElementById('node-name-input').value = '';
    currentNode = null;
    isAdding = false;
});

document.getElementById('cancel-edit-btn').addEventListener('click', () => {
    document.getElementById('edit-section').style.display = 'none';
    document.getElementById('action-buttons').style.display = 'flex';
    isAdding = false;
});

document.getElementById('cancel-delete-btn').addEventListener('click', () => {
    document.getElementById('delete-section').style.display = 'none';
    document.getElementById('action-buttons').style.display = 'flex';
    isAdding = false;
});

document.getElementById('cancel-action-btn').addEventListener('click', () => {
    document.getElementById('edit-node-popup').style.display = 'none';
    document.getElementById('node-name-input').value = '';
    currentNode = null;
    isAdding = false;
});

document.getElementById('edit-node-popup').addEventListener('click', (event) => {
    if (event.target.id === 'edit-node-popup') {
        document.getElementById('edit-node-popup').style.display = 'none';
        document.getElementById('node-name-input').value = '';
        currentNode = null;
        isAdding = false;
    }
});
