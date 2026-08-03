import React, { useState } from 'react';
import { Package, Plus, ArrowUpRight, ArrowDownLeft, AlertTriangle } from 'lucide-react';
import { StockItem } from '../types';
import { formatCurrency, getStockCategories, getDepartments, todayStr } from '../lib/storage';
import { useDataStore } from '../store/dataStore';
import { useUIStore } from '../store/uiStore';

interface InventoryProps {
  onAddStockItem: (item: Partial<StockItem>) => void;
  onRecordMovement: (mov: Partial<StockItem>) => void;
}

export const Inventory: React.FC<InventoryProps> = ({
  onAddStockItem,
  onRecordMovement
}) => {
  const stockItems = useDataStore(s => s.stockItems);
  const movements = useDataStore(s => s.movements);
  const showToast = useUIStore(s => s.showToast);

  const stockCategories = getStockCategories();
  const departments = getDepartments();

  const [name, setName] = useState('');
  const [category, setCategory] = useState(stockCategories[0] || 'Food Supplies');
  const [quantity, setQuantity] = useState<number>(0);
  const [cost, setCost] = useState<number>(0);
  const [reorder, setReorder] = useState<number>(5);

  const [selectedItemId, setSelectedItemId] = useState<number>(stockItems[0]?.id || 1);
  const [movType, setMovType] = useState<'IN' | 'OUT'>('IN');
  const [movQty, setMovQty] = useState<number>(1);
  const [destination, setDestination] = useState(departments[0] || 'Kitchen');
  const [notes, setNotes] = useState('');

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Stock item name required.', 'error');
      return;
    }

    onAddStockItem({
      name: name.trim(),
      category,
      quantity: Number(quantity),
      unit_cost: Number(cost),
      reorder_level: Number(reorder)
    });

    setName('');
    setQuantity(0);
    setCost(0);
  };

  const handleRecordMovement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItemId || !movQty || movQty <= 0) {
      showToast('Please select an item and valid quantity.', 'error');
      return;
    }

    onRecordMovement({
      item_id: selectedItemId,
      type: movType,
      qty: Number(movQty),
      destination: movType === 'OUT' ? destination : '',
      notes,
      date: todayStr()
    });

    setNotes('');
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="border-b border-[color:var(--border-beige-light)] pb-3">
        <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
          <Package className="w-6 h-6 text-[color:var(--gold)]" />
          STORES & INVENTORY MANAGEMENT
        </h1>
        <p className="text-xs text-gray-500 mt-0.5">Track store inventory, stock receipts (Stock In), and issues (Stock Out)</p>
      </div>

      {/* Forms Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Record Movement */}
        <form onSubmit={handleRecordMovement} className="bg-white p-5 rounded-lg border border-[color:var(--border-beige)] shadow-sm space-y-3 text-xs">
          <h3 className="font-semibold text-xs text-[color:var(--brand)] border-b pb-1">Record Stock Movement</h3>

          <div>
            <label className="block font-semibold text-gray-700 mb-1">Select Item</label>
            <select
              value={selectedItemId}
              onChange={e => setSelectedItemId(Number(e.target.value))}
              className="w-full p-2 border border-gray-300 rounded"
            >
              {stockItems.map(s => (
                <option key={s.id} value={s.id}>
                  {s.name} (Current Qty: {s.quantity})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Movement Type</label>
              <select
                value={movType}
                onChange={e => setMovType(e.target.value as 'IN' | 'OUT')}
                className="w-full p-2 border border-gray-300 rounded"
              >
                <option value="IN">Stock In (Receive / Purchase)</option>
                <option value="OUT">Stock Out (Issue to Dept)</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1">Quantity</label>
              <input
                type="number"
                min="1"
                value={movQty}
                onChange={e => setMovQty(Number(e.target.value))}
                className="w-full p-2 border border-gray-300 rounded font-bold"
              />
            </div>
          </div>

          {movType === 'OUT' && (
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Issue to Department</label>
              <select
                value={destination}
                onChange={e => setDestination(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded"
              >
                {departments.map(d => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block font-semibold text-gray-700 mb-1">Notes / Remarks</label>
            <input
              type="text"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="e.g. Received from supplier Invoice #441"
              className="w-full p-2 border border-gray-300 rounded"
            />
          </div>

          <button
            type="submit"
            className="w-full py-2 bg-[color:var(--brand)] text-white font-bold rounded shadow hover:bg-[color:var(--brand-dark)]"
          >
            RECORD MOVEMENT
          </button>
        </form>

        {/* Add New Stock Item */}
        <form onSubmit={handleAddItem} className="bg-white p-5 rounded-lg border border-[color:var(--border-beige)] shadow-sm space-y-3 text-xs">
          <h3 className="font-semibold text-xs text-[color:var(--brand)] border-b pb-1">Create Stock Item</h3>

          <div>
            <label className="block font-semibold text-gray-700 mb-1">Item Name *</label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. Rice 50kg bag"
              className="w-full p-2 border border-gray-300 rounded"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Category</label>
              <select
                value={category}
                onChange={e => setCategory(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded"
              >
                {stockCategories.map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1">Reorder Alert Level</label>
              <input
                type="number"
                value={reorder}
                onChange={e => setReorder(Number(e.target.value))}
                className="w-full p-2 border border-gray-300 rounded"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Initial Qty</label>
              <input
                type="number"
                value={quantity}
                onChange={e => setQuantity(Number(e.target.value))}
                className="w-full p-2 border border-gray-300 rounded"
              />
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1">Unit Cost (â‚¦)</label>
              <input
                type="number"
                value={cost}
                onChange={e => setCost(Number(e.target.value))}
                className="w-full p-2 border border-gray-300 rounded"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-2 bg-[color:var(--green)] text-white font-bold rounded shadow hover:bg-[color:var(--green-dark)]"
          >
            ADD ITEM TO STORES
          </button>
        </form>
      </div>

      {/* Stock Items Directory */}
      <div className="bg-white rounded-lg border border-[color:var(--border-beige)] shadow-sm overflow-hidden p-4 space-y-2">
        <h3 className="font-semibold text-xs text-[color:var(--brand)]">Stock Inventory Status</h3>
        <table className="w-full text-xs text-left">
          <thead className="bg-[color:var(--brand)] text-white">
            <tr>
              <th className="p-2.5">Item Name</th>
              <th className="p-2.5">Category</th>
              <th className="p-2.5 text-right">Quantity</th>
              <th className="p-2.5 text-right">Unit Cost</th>
              <th className="p-2.5 text-right">Total Valuation</th>
              <th className="p-2.5 text-center">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {stockItems.map(s => {
              const isLow = s.quantity <= s.reorder_level;
              return (
                <tr key={s.id} className="hover:bg-[color:var(--surface-cream)]">
                  <td className="p-2.5 font-bold text-[color:var(--brand)]">{s.name}</td>
                  <td className="p-2.5">{s.category}</td>
                  <td className="p-2.5 text-right font-semibold">{s.quantity}</td>
                  <td className="p-2.5 text-right">{formatCurrency(s.unit_cost)}</td>
                  <td className="p-2.5 text-right font-bold">{formatCurrency(s.quantity * s.unit_cost)}</td>
                  <td className="p-2.5 text-center">
                    {isLow ? (
                      <span className="inline-flex items-center gap-1 text-[color:var(--red)] bg-[color:var(--surface-cream)] px-2 py-0.5 rounded text-[10px] font-bold">
                        <AlertTriangle className="w-3 h-3" />
                        REORDER
                      </span>
                    ) : (
                      <span className="text-[color:var(--green)] bg-[color:var(--surface-cream)] px-2 py-0.5 rounded text-[10px] font-bold">
                        OK
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
