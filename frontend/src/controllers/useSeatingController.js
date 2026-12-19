// Frontend Controller: owns UI state, API actions, search filtering, and live diff highlights
import { useCallback, useEffect, useMemo, useState } from "react";
import { seatingApi } from "../api/seatingApi";
import { buildSeatingCsv } from "../models/seatingModel";

export function useSeatingController() {
  const [plan, setPlan] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [commandInput, setCommandInput] = useState("");
  const [selectedTableId, setSelectedTableId] = useState("T01");
  const [searchQuery, setSearchQuery] = useState("");
  const [lastFeedback, setLastFeedback] = useState(null);

  const loadPlan = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await seatingApi.getPlan();
      setPlan(data);
    } catch (err) {
      setError(err.message || "Could not reach seating backend");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    seatingApi
      .getPlan()
      .then((data) => {
        if (active) setPlan(data);
      })
      .catch((err) => {
        if (active) setError(err.message || "Could not reach seating backend");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const runCommand = useCallback(async (text) => {
    const trimmed = (text ?? commandInput).trim();
    if (!trimmed) return;
    setBusy(true);
    setError("");
    try {
      const data = await seatingApi.sendCommand(trimmed);
      setPlan(data);
      setLastFeedback(data.parsed || null);
      if (data.parsed?.focusTableId) {
        setSelectedTableId(data.parsed.focusTableId);
      }
      if (data.parsed?.parserMode !== "unmatched" && data.parsed?.parserMode !== "blocked") {
        setCommandInput("");
      }
    } catch (err) {
      setError(err.message || "Command failed");
    } finally {
      setBusy(false);
    }
  }, [commandInput]);

  const updateHeaterCount = useCallback(async (count) => {
    setBusy(true);
    setError("");
    try {
      const data = await seatingApi.setHeatedTables(count);
      setPlan(data);
      setLastFeedback(data.parsed || null);
    } catch (err) {
      setError(err.message || "Failed to update heated tables");
    } finally {
      setBusy(false);
    }
  }, []);

  const resetAll = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const data = await seatingApi.resetPlan();
      setPlan(data);
      setLastFeedback({ parserMode: "reset", summary: "Reset to baseline v1 (392 guests, 12 heated tables)" });
      setSelectedTableId("T01");
      setSearchQuery("");
    } catch (err) {
      setError(err.message || "Reset failed");
    } finally {
      setBusy(false);
    }
  }, []);

  const deleteRule = useCallback(async (ruleId) => {
    setBusy(true);
    setError("");
    try {
      const data = await seatingApi.deleteRule(ruleId);
      setPlan(data);
      setLastFeedback(data.parsed || null);
    } catch (err) {
      setError(err.message || "Failed to delete rule");
    } finally {
      setBusy(false);
    }
  }, []);

  const clearAllRules = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const data = await seatingApi.clearRules();
      setPlan(data);
      setLastFeedback(data.parsed || null);
    } catch (err) {
      setError(err.message || "Failed to clear rules");
    } finally {
      setBusy(false);
    }
  }, []);

  // Sets for fast map highlighting
  const movedTableIds = useMemo(() => {
    const set = new Set();
    if (!plan?.diff) return set;
    for (const m of plan.diff.movedGuests || []) {
      set.add(m.to);
    }
    for (const n of plan.diff.newlySeated || []) {
      set.add(n.to);
    }
    return set;
  }, [plan]);

  const movedGuestIds = useMemo(() => {
    const set = new Set();
    if (!plan?.diff) return set;
    for (const m of plan.diff.movedGuests || []) set.add(m.id);
    for (const n of plan.diff.newlySeated || []) set.add(n.id);
    return set;
  }, [plan]);

  const matchingTableIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const set = new Set();
    if (!q || !plan?.tables) return set;
    for (const t of plan.tables) {
      if (
        t.id.toLowerCase().includes(q) ||
        t.seatDetails.some(
          (g) => g.name.toLowerCase().includes(q) || g.family.toLowerCase().includes(q)
        )
      ) {
        set.add(t.id);
      }
    }
    return set;
  }, [plan, searchQuery]);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !plan?.tables) return [];
    const results = [];
    for (const t of plan.tables) {
      if (t.id.toLowerCase().includes(q)) {
        results.push({ key: t.id, label: `Table ${t.id}`, tableId: t.id, zone: t.zone });
      }
      for (const g of t.seatDetails) {
        if (g.name.toLowerCase().includes(q) || g.family.toLowerCase().includes(q)) {
          results.push({ key: g.id, label: g.name, tableId: t.id, zone: t.zone });
        }
        if (results.length >= 6) return results;
      }
      if (results.length >= 6) return results;
    }
    return results;
  }, [plan, searchQuery]);

  const exportCsv = useCallback(() => {
    if (!plan) return;
    const csv = buildSeatingCsv(plan);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `shaadi-seating-plan-v${plan.version || 1}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [plan]);

  const selectedTable = useMemo(() => {
    if (!plan?.tables) return null;
    return plan.tables.find((t) => t.id === selectedTableId) || plan.tables[0];
  }, [plan, selectedTableId]);

  return {
    plan,
    loading,
    busy,
    error,
    commandInput,
    setCommandInput,
    selectedTable,
    selectedTableId,
    setSelectedTableId,
    searchQuery,
    setSearchQuery,
    lastFeedback,
    movedTableIds,
    movedGuestIds,
    matchingTableIds,
    searchMatches,
    runCommand,
    updateHeaterCount,
    resetAll,
    deleteRule,
    clearAllRules,
    exportCsv,
    reload: loadPlan,
  };
}
