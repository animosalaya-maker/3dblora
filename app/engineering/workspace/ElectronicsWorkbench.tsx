"use client";

import { useMemo, useState } from "react";
import type { MouseEvent } from "react";
import {
  electronicsBomCsv, electronicsComponentLabels, electronicsComponentTypes, electronicsNetlistCsv,
  electronicsPinCounts, validateElectronicsDesign,
  type ElectronicsComponent, type ElectronicsComponentType, type ElectronicsDesign, type ElectronicsEndpoint
} from "@/lib/electronics";

type Props = {
  value: ElectronicsDesign;
  board: { width: number; depth: number; layers: number; thickness: number };
  onChange: (design: ElectronicsDesign) => void;
};

const prefix: Record<ElectronicsComponentType, string> = {
  resistor: "R", capacitor: "C", led: "D", diode: "D", ic: "U", connector: "J", switch: "SW", battery: "BT", regulator: "VR"
};

function pinPosition(component: ElectronicsComponent, pin: number) {
  let localX = 0;
  let localY = 0;
  if (component.type === "ic") {
    const row = pin <= 4 ? pin - 1 : 8 - pin;
    localX = pin <= 4 ? -10 : 10;
    localY = (row - 1.5) * 3;
  } else if (electronicsPinCounts[component.type] === 3) {
    if (pin === 1) localX = -7;
    else if (pin === 2) localX = 7;
    else localY = 7;
  } else {
    localX = pin === 1 ? -7 : 7;
  }
  const angle = component.rotation * Math.PI / 180;
  return {
    x: component.x + localX * Math.cos(angle) - localY * Math.sin(angle),
    y: component.y + localX * Math.sin(angle) + localY * Math.cos(angle)
  };
}

function download(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ElectronicsWorkbench({ value, board, onChange }: Props) {
  const [tool, setTool] = useState<ElectronicsComponentType | "select">("resistor");
  const [pendingPin, setPendingPin] = useState<ElectronicsEndpoint | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const issues = useMemo(() => validateElectronicsDesign(value, { width: board.width, depth: board.depth }), [value, board.width, board.depth]);
  const errors = issues.filter(item => item.severity === "error");
  const warnings = issues.filter(item => item.severity === "warning");
  const selected = value.components.find(item => item.id === selectedId);

  function addComponent(event: MouseEvent<SVGSVGElement>) {
    if (tool === "select") { setSelectedId(null); return; }
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.round(((event.clientX - rect.left) / rect.width) * board.width);
    const y = Math.round(((event.clientY - rect.top) / rect.height) * board.depth);
    const prefixCode = prefix[tool];
    let index = value.components.filter(item => item.ref.startsWith(prefixCode)).length + 1;
    while (value.components.some(item => item.ref === prefixCode + index)) index++;
    const component: ElectronicsComponent = {
      id: tool + "-" + index + "-" + Date.now().toString(36),
      ref: prefixCode + index,
      type: tool,
      value: tool === "resistor" ? "10kΩ" : tool === "capacitor" ? "100nF" : tool === "led" ? "Red" : tool === "battery" ? "5V" : "",
      x: Math.max(10, Math.min(board.width - 10, x)),
      y: Math.max(10, Math.min(board.depth - 10, y)),
      rotation: 0
    };
    onChange({ ...value, components: [...value.components, component] });
    setSelectedId(component.id);
    setNotice("تمت إضافة " + component.ref + "؛ اضغط على أطراف المكونات لربطها.");
  }

  function clickPin(event: MouseEvent<SVGCircleElement>, endpoint: ElectronicsEndpoint) {
    event.stopPropagation();
    if (!pendingPin) {
      setPendingPin(endpoint);
      setNotice("اختر الطرف الثاني لإكمال السلك.");
      return;
    }
    if (pendingPin.componentId === endpoint.componentId && pendingPin.pin === endpoint.pin) {
      setPendingPin(null);
      setNotice("تم إلغاء اختيار الطرف.");
      return;
    }
    const duplicate = value.wires.some(wire =>
      (wire.from.componentId === pendingPin.componentId && wire.from.pin === pendingPin.pin && wire.to.componentId === endpoint.componentId && wire.to.pin === endpoint.pin) ||
      (wire.to.componentId === pendingPin.componentId && wire.to.pin === pendingPin.pin && wire.from.componentId === endpoint.componentId && wire.from.pin === endpoint.pin)
    );
    if (duplicate) {
      setNotice("هذا السلك موجود مسبقاً.");
      setPendingPin(null);
      return;
    }
    const wireId = "wire-" + (value.wires.length + 1) + "-" + Date.now().toString(36);
    onChange({ ...value, wires: [...value.wires, { id: wireId, from: pendingPin, to: endpoint }] });
    setPendingPin(null);
    setNotice("تم إنشاء اتصال جديد. راجع قواعد التوصيل قبل اعتماد المخطط.");
  }

  function updateSelected(patch: Partial<ElectronicsComponent>) {
    if (!selected) return;
    onChange({ ...value, components: value.components.map(item => item.id === selected.id ? { ...item, ...patch } : item) });
  }

  function removeSelected() {
    if (!selected) return;
    onChange({
      ...value,
      components: value.components.filter(item => item.id !== selected.id),
      wires: value.wires.filter(wire => wire.from.componentId !== selected.id && wire.to.componentId !== selected.id)
    });
    setSelectedId(null);
    setNotice("تم حذف المكوّن وتوصيلاته.");
  }

  const componentById = new Map(value.components.map(item => [item.id, item]));
  const wireLines = value.wires.map(wire => {
    const from = componentById.get(wire.from.componentId);
    const to = componentById.get(wire.to.componentId);
    if (!from || !to) return null;
    return { id: wire.id, a: pinPosition(from, wire.from.pin), b: pinPosition(to, wire.to.pin) };
  }).filter((line): line is NonNullable<typeof line> => line !== null);

  return <section className="engineering-card" style={{ marginBottom: 20, padding: 18, border: "1px solid #b99b5a", borderRadius: 14 }}>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
      <div><span className="engineering-card-scope">ELECTRONICS DESIGN WORKBENCH</span><h2 style={{ margin: "8px 0" }}>محرر الدوائر الإلكترونية وPCB</h2><p>أضف المكونات على اللوحة، ثم اختر طرفين لإنشاء اتصال. جميع المواضع بوحدة mm.</p></div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" onClick={() => download("belora-electronics-bom.csv", electronicsBomCsv(value))}>تصدير BOM CSV</button>
        <button type="button" onClick={() => download("belora-electronics-netlist.csv", electronicsNetlistCsv(value))}>تصدير Netlist CSV</button>
      </div>
    </div>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 8, margin: "14px 0" }}>
      {electronicsComponentTypes.map(type => <button key={type} type="button" aria-pressed={tool === type} onClick={() => { setTool(type); setPendingPin(null); }} style={{ border: tool === type ? "2px solid #c5a35b" : "1px solid #555", background: tool === type ? "#373124" : "#22251f", color: "#f0e7d3", borderRadius: 8, padding: "9px 6px" }}>{electronicsComponentLabels[type]}</button>)}
      <button type="button" aria-pressed={tool === "select"} onClick={() => { setTool("select"); setPendingPin(null); }}>تحديد المكوّن</button>
    </div>
    <div style={{ background: "#171a17", border: "1px solid #4a4d43", borderRadius: 10, padding: 8, overflow: "hidden" }}>
      <div style={{ display: "flex", justifyContent: "space-between", color: "#c9c4b3", fontSize: 12, padding: "4px 6px 10px" }}>
        <span>PCB {board.width} × {board.depth} mm</span><span>{board.layers} طبقات · سماكة {board.thickness} mm</span>
      </div>
      <svg viewBox={`0 0 ${board.width} ${board.depth}`} preserveAspectRatio="none" onClick={addComponent} role="img" aria-label="لوحة إلكترونية تفاعلية لإضافة المكونات وربط الأطراف" style={{ width: "100%", height: 420, display: "block", background: "#20372d", cursor: tool === "select" ? "default" : "crosshair", touchAction: "manipulation" }}>
        <defs><pattern id="pcb-grid" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M5 0H0V5" fill="none" stroke="#385b49" strokeWidth=".15"/></pattern></defs>
        <rect width={board.width} height={board.depth} fill="url(#pcb-grid)" stroke="#d1b36b" strokeWidth=".8"/>
        {wireLines.map(line => <line key={line.id} x1={line.a.x} y1={line.a.y} x2={line.b.x} y2={line.b.y} stroke={selectedWireId === line.id ? "#ff7043" : "#e5bd56"} strokeWidth={selectedWireId === line.id ? "1.4" : ".7"} strokeLinecap="round" onClick={event => { event.stopPropagation(); setSelectedWireId(line.id); setSelectedId(null); }} style={{ cursor: "pointer" }}/>)}
        {value.components.map(component => <g key={component.id} onClick={event => { event.stopPropagation(); setSelectedId(component.id); setTool("select"); }}>
          <rect x={component.x - (component.type === "ic" ? 8 : 5)} y={component.y - (component.type === "ic" ? 6 : 4)} width={component.type === "ic" ? 16 : 10} height={component.type === "ic" ? 12 : 8} rx={component.type === "ic" ? 1 : 2} fill={selectedId === component.id ? "#8c7540" : "#d5d0c2"} stroke={selectedId === component.id ? "#fff0b7" : "#252a25"} strokeWidth=".6" transform={`rotate(${component.rotation} ${component.x} ${component.y})`}/>
          <text x={component.x} y={component.y + 1} textAnchor="middle" fontSize={component.type === "ic" ? 3 : 2.8} fill="#17201b" pointerEvents="none">{component.type === "ic" ? "IC" : component.type === "resistor" ? "R" : component.type === "capacitor" ? "C" : component.type === "connector" ? "J" : component.type === "regulator" ? "VR" : component.type === "battery" ? "BAT" : component.type === "switch" ? "SW" : component.type === "led" ? "LED" : "D"}</text>
          <text x={component.x} y={component.y - (component.type === "ic" ? 9 : 7)} textAnchor="middle" fontSize="3" fill="#f5e8c6" pointerEvents="none">{component.ref}</text>
          {Array.from({ length: electronicsPinCounts[component.type] }, (_, index) => index + 1).map(pin => {
            const point = pinPosition(component, pin);
            const isPending = pendingPin?.componentId === component.id && pendingPin.pin === pin;
            return <circle key={pin} cx={point.x} cy={point.y} r="1.8" fill={isPending ? "#ff7043" : "#e7d49b"} stroke="#17201b" strokeWidth=".45" onClick={event => clickPin(event, { componentId: component.id, pin })} style={{ cursor: "crosshair" }}/>;
          })}
        </g>)}
      </svg>
    </div>
    {notice && <p role="status" style={{ color: "#d9c58e", margin: "10px 0" }}>{notice}</p>}
    {selectedWireId && <button type="button" onClick={() => { onChange({ ...value, wires: value.wires.filter(wire => wire.id !== selectedWireId) }); setSelectedWireId(null); setNotice("تم حذف السلك المحدد."); }} style={{ marginTop: 10 }}>حذف السلك المحدد</button>}
    {selected && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 10, marginTop: 12 }}>
      <label>المرجع<input value={selected.ref} maxLength={5} onChange={event => updateSelected({ ref: event.target.value.toUpperCase() })}/></label>
      <label>القيمة / النوع<input value={selected.value} maxLength={80} onChange={event => updateSelected({ value: event.target.value })}/></label>
      <label>X (mm)<input type="number" min="0" max={board.width} value={selected.x} onChange={event => updateSelected({ x: Number(event.target.value) })}/></label>
      <label>Y (mm)<input type="number" min="0" max={board.depth} value={selected.y} onChange={event => updateSelected({ y: Number(event.target.value) })}/></label>
      <label>الدوران<select value={selected.rotation} onChange={event => updateSelected({ rotation: Number(event.target.value) as 0|90|180|270 })}><option value={0}>0°</option><option value={90}>90°</option><option value={180}>180°</option><option value={270}>270°</option></select></label>
      <button type="button" onClick={removeSelected}>حذف المكوّن</button>
    </div>}
    <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12, color: "#d8d0bd" }}>
      <span>المكونات: {value.components.length}</span><span>التوصيلات: {value.wires.length}</span><span>أخطاء: {errors.length}</span><span>تحذيرات: {warnings.length}</span>
    </div>
    {issues.length > 0 && <ul style={{ margin: "10px 0", paddingInlineStart: 22, color: "#d9c58e" }}>{issues.slice(0, 12).map((issue, index) => <li key={issue.code + index}>{issue.severity === "error" ? "خطأ: " : "تنبيه: "}{issue.message}</li>)}</ul>}
    <p className="engineering-hint" style={{ marginTop: 12 }}>هذا محرر تخطيطي أولي: لا ينفّذ محاكاة SPICE أو توجيهاً آلياً لمسارات النحاس أو DRC/ERC احترافياً، ولا يضمن سلامة الجهد أو التيار أو العزل. لا تعتمد اللوحة للتصنيع أو التوصيل الكهربائي قبل مراجعة مهندس إلكترونيات.</p>
  </section>;
}
