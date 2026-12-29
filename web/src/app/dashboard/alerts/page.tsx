'use client';

import { API_BASE } from '@/lib/config'

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { Card } from '@/components/ui/Card';
import { authGet, authPost, authPut, authDelete, authPatch } from '@/lib/auth';

const API_URL = API_BASE;

interface Server {
    id: string;
    name: string;
    hostname: string;
}

interface Group {
    id: number;
    name: string;
}

interface AlertRule {
    id: number;
    server_id: string | null;
    server_name?: string;
    hostname?: string;
    alert_type: string;
    threshold: number | null;
    enabled: boolean;
    created_at: string;
}

interface AlertHistory {
    id: number;
    server_id: string;
    server_name?: string;
    hostname?: string;
    alert_type: string;
    message: string;
    sent_at: string;
}

interface Usage {
    used: number;
    limit: number;
    plan: string;
    canCreate: boolean;
}

interface MaintenanceWindow {
    id: number;
    server_id: string | null;
    group_id: number | null;
    server_name?: string;
    group_name?: string;
    title: string;
    notes?: string;
    start_time: string;
    end_time: string;
    status: 'active' | 'upcoming' | 'expired';
    created_at: string;
}

interface WebhookEndpoint {
    id: number;
    name: string;
    url: string;
    headers: Record<string, string>;
    alert_types: string[];
    enabled: boolean;
    created_at: string;
    last_triggered?: string;
}

export default function AlertsPage() {
    const router = useRouter();
    const [servers, setServers] = useState<Server[]>([]);
    const [groups, setGroups] = useState<Group[]>([]);
    const [rules, setRules] = useState<AlertRule[]>([]);
    const [history, setHistory] = useState<AlertHistory[]>([]);
    const [usage, setUsage] = useState<Usage>({ used: 0, limit: 1, plan: 'hobby', canCreate: true });
    const [loading, setLoading] = useState(true);
    const [showAddForm, setShowAddForm] = useState(false);

    // Form state
    const [selectedServer, setSelectedServer] = useState<string>('');
    const [alertType, setAlertType] = useState<string>('cpu_high');
    const [threshold, setThreshold] = useState<string>('80');
    const [submitting, setSubmitting] = useState(false);

    // Maintenance states
    const [maintenanceWindows, setMaintenanceWindows] = useState<MaintenanceWindow[]>([]);
    const [showMaintenanceForm, setShowMaintenanceForm] = useState(false);
    const [editingMaintenance, setEditingMaintenance] = useState<MaintenanceWindow | null>(null);
    const [maintForm, setMaintForm] = useState({
        server_id: '' as string,
        group_id: '' as string,
        title: '',
        notes: '',
        start_time: '',
        end_time: '',
    });
    const [submittingMaintenance, setSubmittingMaintenance] = useState(false);

    // Webhook endpoint states
    const [webhookEndpoints, setWebhookEndpoints] = useState<WebhookEndpoint[]>([]);
    const [showWebhookForm, setShowWebhookForm] = useState(false);
    const [editingWebhook, setEditingWebhook] = useState<WebhookEndpoint | null>(null);
    const [webhookForm, setWebhookForm] = useState({
        name: '',
        url: '',
        headers: [] as { key: string; value: string }[],
        alert_types: [] as string[],
        all_types: true,
    });
    const [submittingWebhook, setSubmittingWebhook] = useState(false);
    const [testingWebhookId, setTestingWebhookId] = useState<number | null>(null);
    const [webhookTestResult, setWebhookTestResult] = useState<Record<number, { success: boolean; message: string }>>({});

    const ALL_ALERT_TYPES = ['server_offline', 'cpu_high', 'memory_high', 'disk_high', 'disk_projection'];

    useEffect(() => {
        fetchData();
    }, []);

    async function fetchData() {
        try {
            const token = localStorage.getItem('boxwatch_token');
            if (!token) {
                router.push('/login');
                return;
            }

            // Fetch servers
            const serversRes = await fetch(`${API_URL}/servers`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (serversRes.ok) {
                const serversData = await serversRes.json();
                setServers(serversData.servers || []);
            }

            // Fetch alert rules
            const rulesRes = await fetch(`${API_URL}/alerts`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (rulesRes.ok) {
                const rulesData = await rulesRes.json();
                setRules(rulesData.rules || []);
                if (rulesData.usage) {
                    setUsage(rulesData.usage);
                }
            }

            // Fetch alert history
            const historyRes = await fetch(`${API_URL}/alerts/history?limit=20`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (historyRes.ok) {
                const historyData = await historyRes.json();
                setHistory(historyData.history || []);
            }

            // Fetch groups
            try {
                const groupsData = await authGet(`${API_URL}/groups`);
                setGroups(groupsData.groups || groupsData || []);
            } catch {
                // groups endpoint may not exist yet
            }

            // Fetch maintenance windows
            try {
                const maintData = await authGet(`${API_URL}/maintenance`);
                setMaintenanceWindows(maintData.windows || maintData || []);
            } catch {
                // maintenance endpoint may not exist yet
            }

            // Fetch webhook endpoints
            try {
                const webhooksData = await authGet(`${API_URL}/webhooks`);
                setWebhookEndpoints(webhooksData.webhooks || webhooksData || []);
            } catch {
                // webhooks endpoint may not exist yet
            }

            setLoading(false);
        } catch (error) {
            console.error('Failed to fetch data:', error);
            setLoading(false);
        }
    }

    async function handleAddRule(e: React.FormEvent) {
        e.preventDefault();
        setSubmitting(true);

        try {
            const token = localStorage.getItem('boxwatch_token');
            const res = await fetch(`${API_URL}/alerts`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    server_id: selectedServer || null,
                    alert_type: alertType,
                    threshold: alertType === 'server_offline' ? null : parseInt(threshold)
                })
            });

            if (res.ok) {
                setShowAddForm(false);
                setSelectedServer('');
                setAlertType('cpu_high');
                setThreshold('80');
                fetchData();
            } else {
                const error = await res.json();
                alert(error.error || 'Failed to create alert rule');
            }
        } catch (error) {
            console.error('Failed to create rule:', error);
            alert('Failed to create alert rule');
        } finally {
            setSubmitting(false);
        }
    }

    async function toggleRule(ruleId: number, enabled: boolean) {
        try {
            const token = localStorage.getItem('boxwatch_token');
            const res = await fetch(`${API_URL}/alerts/${ruleId}`, {
                method: 'PATCH',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ enabled })
            });

            if (res.ok) {
                fetchData();
            }
        } catch (error) {
            console.error('Failed to toggle rule:', error);
        }
    }

    async function deleteRule(ruleId: number) {
        if (!confirm('Are you sure you want to delete this alert rule?')) {
            return;
        }

        try {
            const token = localStorage.getItem('boxwatch_token');
            const res = await fetch(`${API_URL}/alerts/${ruleId}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (res.ok) {
                fetchData();
            }
        } catch (error) {
            console.error('Failed to delete rule:', error);
        }
    }

    // Maintenance handlers
    function openMaintenanceForm(window?: MaintenanceWindow) {
        if (window) {
            setEditingMaintenance(window);
            setMaintForm({
                server_id: window.server_id || '',
                group_id: window.group_id ? String(window.group_id) : '',
                title: window.title,
                notes: window.notes || '',
                start_time: window.start_time ? new Date(window.start_time).toISOString().slice(0, 16) : '',
                end_time: window.end_time ? new Date(window.end_time).toISOString().slice(0, 16) : '',
            });
        } else {
            setEditingMaintenance(null);
            setMaintForm({ server_id: '', group_id: '', title: '', notes: '', start_time: '', end_time: '' });
        }
        setShowMaintenanceForm(true);
    }

    async function handleMaintenanceSubmit(e: React.FormEvent) {
        e.preventDefault();
        setSubmittingMaintenance(true);
        try {
            const payload: Record<string, unknown> = {
                title: maintForm.title,
                notes: maintForm.notes || undefined,
                start_time: new Date(maintForm.start_time).toISOString(),
                end_time: new Date(maintForm.end_time).toISOString(),
            };
            if (maintForm.server_id) payload.server_id = maintForm.server_id;
            if (maintForm.group_id) payload.group_id = parseInt(maintForm.group_id);

            if (editingMaintenance) {
                await authPut(`${API_URL}/maintenance/${editingMaintenance.id}`, payload);
            } else {
                await authPost(`${API_URL}/maintenance`, payload);
            }
            setShowMaintenanceForm(false);
            fetchData();
        } catch (err: any) {
            alert(err.message || 'Failed to save maintenance window');
        } finally {
            setSubmittingMaintenance(false);
        }
    }

    async function deleteMaintenance(id: number) {
        if (!confirm('Delete this maintenance window?')) return;
        try {
            await authDelete(`${API_URL}/maintenance/${id}`);
            fetchData();
        } catch (err: any) {
            alert(err.message || 'Failed to delete maintenance window');
        }
    }

    // Webhook handlers
    function openWebhookForm(webhook?: WebhookEndpoint) {
        if (webhook) {
            setEditingWebhook(webhook);
            const headerPairs = Object.entries(webhook.headers || {}).map(([key, value]) => ({ key, value }));
            const isAllTypes = webhook.alert_types.length === 0 || webhook.alert_types.length === ALL_ALERT_TYPES.length;
            setWebhookForm({
                name: webhook.name,
                url: webhook.url,
                headers: headerPairs.length > 0 ? headerPairs : [],
                alert_types: webhook.alert_types || [],
                all_types: isAllTypes,
            });
        } else {
            setEditingWebhook(null);
            setWebhookForm({ name: '', url: '', headers: [], alert_types: [], all_types: true });
        }
        setShowWebhookForm(true);
    }

    async function handleWebhookSubmit(e: React.FormEvent) {
        e.preventDefault();
        setSubmittingWebhook(true);
        try {
            const headersObj: Record<string, string> = {};
            webhookForm.headers.forEach(h => {
                if (h.key.trim()) headersObj[h.key.trim()] = h.value;
            });

            const payload = {
                name: webhookForm.name,
                url: webhookForm.url,
                headers: headersObj,
                alert_types: webhookForm.all_types ? ALL_ALERT_TYPES : webhookForm.alert_types,
            };

            if (editingWebhook) {
                await authPut(`${API_URL}/webhooks/${editingWebhook.id}`, payload);
            } else {
                await authPost(`${API_URL}/webhooks`, payload);
            }
            setShowWebhookForm(false);
            fetchData();
        } catch (err: any) {
            alert(err.message || 'Failed to save webhook');
        } finally {
            setSubmittingWebhook(false);
        }
    }

    async function toggleWebhook(id: number, enabled: boolean) {
        try {
            await authPut(`${API_URL}/webhooks/${id}`, { enabled });
            setWebhookEndpoints(prev => prev.map(w => w.id === id ? { ...w, enabled } : w));
        } catch (err: any) {
            alert(err.message || 'Failed to toggle webhook');
        }
    }

    async function deleteWebhook(id: number) {
        if (!confirm('Delete this webhook endpoint?')) return;
        try {
            await authDelete(`${API_URL}/webhooks/${id}`);
            fetchData();
        } catch (err: any) {
            alert(err.message || 'Failed to delete webhook');
        }
    }

    async function testWebhook(id: number) {
        setTestingWebhookId(id);
        setWebhookTestResult(prev => {
            const next = { ...prev };
            delete next[id];
            return next;
        });
        try {
            await authPost(`${API_URL}/webhooks/${id}/test`, {});
            setWebhookTestResult(prev => ({ ...prev, [id]: { success: true, message: 'Test sent successfully' } }));
        } catch (err: any) {
            setWebhookTestResult(prev => ({ ...prev, [id]: { success: false, message: err.message || 'Test failed' } }));
        } finally {
            setTestingWebhookId(null);
        }
    }

    function addHeaderPair() {
        setWebhookForm(prev => ({ ...prev, headers: [...prev.headers, { key: '', value: '' }] }));
    }

    function removeHeaderPair(index: number) {
        setWebhookForm(prev => ({ ...prev, headers: prev.headers.filter((_, i) => i !== index) }));
    }

    function updateHeaderPair(index: number, field: 'key' | 'value', val: string) {
        setWebhookForm(prev => ({
            ...prev,
            headers: prev.headers.map((h, i) => i === index ? { ...h, [field]: val } : h),
        }));
    }

    function toggleAlertType(type: string) {
        setWebhookForm(prev => {
            const types = prev.alert_types.includes(type)
                ? prev.alert_types.filter(t => t !== type)
                : [...prev.alert_types, type];
            return { ...prev, alert_types: types, all_types: false };
        });
    }

    const alertTypeLabels: Record<string, string> = {
        'server_offline': 'Server Offline',
        'cpu_high': 'High CPU Usage',
        'memory_high': 'High Memory Usage',
        'disk_high': 'High Disk (/) Usage',
        'disk_mnt_high': 'High Disk (/mnt) Usage',
        'disk_projection': 'Disk Projection Warning',
    };

    const alertTypeEmojis: Record<string, string> = {
        'server_offline': '🔴',
        'cpu_high': '🔥',
        'memory_high': '💾',
        'disk_high': '💿',
        'disk_mnt_high': '💿',
        'disk_projection': '📈',
    };

    function getMaintenanceStatusBadge(status: string) {
        switch (status) {
            case 'active':
                return <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-emerald-500/20 text-emerald-400">Active</span>;
            case 'upcoming':
                return <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-amber-500/20 text-amber-400">Upcoming</span>;
            case 'expired':
                return <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-slate-500/20 text-slate-400">Expired</span>;
            default:
                return <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-slate-500/20 text-slate-400">{status}</span>;
        }
    }

    if (loading) {
        return (
            <div className="p-8">
                <div className="animate-pulse">
                    <div className="h-8 bg-slate-700 rounded w-1/4 mb-8"></div>
                    <div className="h-64 bg-slate-700 rounded"></div>
                </div>
            </div>
        );
    }

    return (
        <div className="p-8 space-y-8">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-bold text-slate-100">Alert Rules</h1>
                    <p className="text-slate-400 mt-2">Get notified when servers need attention</p>
                </div>
                <div className="flex items-center gap-4">
                    {/* Usage indicator */}
                    <div className="text-right">
                        <div className="text-sm text-slate-400">
                            <span className={usage.used >= usage.limit ? 'text-red-400' : 'text-cyan-400'}>{usage.used}</span>
                            <span className="text-slate-500">/{usage.limit}</span>
                            <span className="ml-1">alerts</span>
                        </div>
                    </div>
                    {usage.canCreate ? (
                        <Button onClick={() => setShowAddForm(!showAddForm)}>
                            {showAddForm ? 'Cancel' : '+ Add Alert Rule'}
                        </Button>
                    ) : (
                        <span className="px-4 py-2 text-slate-400 text-sm">
                            Delete an unused alert to add more
                        </span>
                    )}
                </div>
            </div>

            {/* Limit reached banner */}
            {!usage.canCreate && (
                <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <span className="text-2xl">&#9888;</span>
                        <div>
                            <p className="text-amber-400 font-medium">Alert limit reached</p>
                            <p className="text-slate-400 text-sm">
                                Your account allows {usage.limit} alert{usage.limit !== 1 ? 's' : ''}.
                                Delete an unused alert to add more.
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {/* Add Alert Form */}
            {showAddForm && (
                <Card>
                    <form onSubmit={handleAddRule} className="space-y-4">
                        <h2 className="text-xl font-semibold text-slate-100 mb-4">Create New Alert Rule</h2>

                        <div>
                            <Label htmlFor="server">Server</Label>
                            <select
                                id="server"
                                value={selectedServer}
                                onChange={(e) => setSelectedServer(e.target.value)}
                                className="w-full px-4 py-2 bg-slate-700 border border-slate-600 rounded-lg text-slate-100 focus:ring-2 focus:ring-cyan-500"
                            >
                                <option value="">All Servers</option>
                                {servers.map(server => (
                                    <option key={server.id} value={server.id}>
                                        {server.name || server.hostname}
                                    </option>
                                ))}
                            </select>
                            <p className="text-sm text-slate-400 mt-1">Leave as &ldquo;All Servers&rdquo; to monitor all servers</p>
                        </div>

                        <div>
                            <Label htmlFor="alertType">Alert Type</Label>
                            <select
                                id="alertType"
                                value={alertType}
                                onChange={(e) => setAlertType(e.target.value)}
                                className="w-full px-4 py-2 bg-slate-700 border border-slate-600 rounded-lg text-slate-100 focus:ring-2 focus:ring-cyan-500"
                            >
                                <option value="cpu_high">High CPU Usage</option>
                                <option value="memory_high">High Memory Usage</option>
                                <option value="disk_high">High Disk (/) Usage</option>
                                <option value="disk_mnt_high">High Disk (/mnt) Usage</option>
                                <option value="server_offline">Server Offline</option>
                            </select>
                        </div>

                        {alertType !== 'server_offline' && (
                            <div>
                                <Label htmlFor="threshold">Threshold (%)</Label>
                                <Input
                                    id="threshold"
                                    type="number"
                                    min="1"
                                    max="100"
                                    value={threshold}
                                    onChange={(e) => setThreshold(e.target.value)}
                                    placeholder="80"
                                />
                                <p className="text-sm text-slate-400 mt-1">Alert when usage exceeds this percentage</p>
                            </div>
                        )}

                        <div className="flex gap-3 pt-2">
                            <Button type="submit" disabled={submitting}>
                                {submitting ? 'Creating...' : 'Create Alert Rule'}
                            </Button>
                            <Button type="button" onClick={() => setShowAddForm(false)} className="bg-slate-600 hover:bg-slate-500">
                                Cancel
                            </Button>
                        </div>
                    </form>
                </Card>
            )}

            {/* Alert Rules List */}
            <Card>
                <h2 className="text-xl font-semibold text-slate-100 mb-4">Active Alert Rules</h2>

                {rules.length === 0 ? (
                    <div className="text-center py-12">
                        <div className="text-6xl mb-4">&#128276;</div>
                        <p className="text-slate-400 mb-4">No alert rules configured yet</p>
                        <Button onClick={() => setShowAddForm(true)}>Create Your First Alert</Button>
                    </div>
                ) : (
                    <div className="space-y-3">
                        {rules.map(rule => (
                            <div
                                key={rule.id}
                                className="flex items-center justify-between p-4 bg-slate-700/50 rounded-lg border border-slate-600"
                            >
                                <div className="flex items-center gap-4">
                                    <div className="text-3xl">{alertTypeEmojis[rule.alert_type]}</div>
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <span className="font-medium text-slate-100">
                                                {alertTypeLabels[rule.alert_type]}
                                            </span>
                                            {rule.threshold && (
                                                <span className="text-sm text-slate-400">
                                                    (&ge; {rule.threshold}%)
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-sm text-slate-400 mt-1">
                                            {rule.server_id ? (
                                                <>Server: {rule.server_name || rule.hostname}</>
                                            ) : (
                                                <>All servers</>
                                            )}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-center gap-3">
                                    <button
                                        onClick={() => toggleRule(rule.id, !rule.enabled)}
                                        className={`px-3 py-1 rounded-lg text-sm font-medium transition-colors ${
                                            rule.enabled
                                                ? 'bg-green-500/20 text-green-400 hover:bg-green-500/30'
                                                : 'bg-slate-600 text-slate-400 hover:bg-slate-500'
                                        }`}
                                    >
                                        {rule.enabled ? 'Enabled' : 'Disabled'}
                                    </button>
                                    <button
                                        onClick={() => deleteRule(rule.id)}
                                        className="px-3 py-1 bg-red-500/20 text-red-400 hover:bg-red-500/30 rounded-lg text-sm font-medium transition-colors"
                                    >
                                        Delete
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </Card>

            {/* Alert History */}
            <Card>
                <h2 className="text-xl font-semibold text-slate-100 mb-4">Recent Alerts</h2>

                {history.length === 0 ? (
                    <div className="text-center py-8">
                        <p className="text-slate-400">No alerts sent yet</p>
                    </div>
                ) : (
                    <div className="space-y-2">
                        {history.map(alert => (
                            <div
                                key={alert.id}
                                className="p-4 bg-slate-700/30 rounded-lg border border-slate-600"
                            >
                                <div className="flex items-start justify-between">
                                    <div className="flex items-start gap-3">
                                        <div className="text-2xl">{alertTypeEmojis[alert.alert_type]}</div>
                                        <div>
                                            <div className="font-medium text-slate-100">
                                                {alertTypeLabels[alert.alert_type]}
                                            </div>
                                            <p className="text-sm text-slate-300 mt-1">{alert.message}</p>
                                            <p className="text-xs text-slate-400 mt-2">
                                                {alert.server_name || alert.hostname} &bull; {new Date(alert.sent_at).toLocaleString()}
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </Card>

            {/* Maintenance Windows Section */}
            <Card>
                <div className="flex items-center justify-between mb-4">
                    <h2 className="text-xl font-semibold text-slate-100">Maintenance Windows</h2>
                    <button
                        onClick={() => openMaintenanceForm()}
                        className="px-4 py-2 bg-gradient-to-r from-cyan-500 to-emerald-500 text-white font-semibold rounded-lg hover:from-cyan-400 hover:to-emerald-400 transition-all text-sm"
                    >
                        Schedule Maintenance
                    </button>
                </div>

                {/* Maintenance Form */}
                {showMaintenanceForm && (
                    <form onSubmit={handleMaintenanceSubmit} className="mb-6 p-4 bg-slate-800/50 border border-slate-700 rounded-lg space-y-4">
                        <h3 className="text-lg font-medium text-slate-100">
                            {editingMaintenance ? 'Edit Maintenance Window' : 'Schedule Maintenance'}
                        </h3>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm text-slate-400 mb-1">Server (optional)</label>
                                <select
                                    value={maintForm.server_id}
                                    onChange={(e) => setMaintForm(prev => ({ ...prev, server_id: e.target.value, group_id: '' }))}
                                    className="w-full px-4 py-2 bg-slate-700 border border-slate-600 rounded-lg text-slate-100 focus:ring-2 focus:ring-cyan-500"
                                >
                                    <option value="">None</option>
                                    {servers.map(s => (
                                        <option key={s.id} value={s.id}>{s.name || s.hostname}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-sm text-slate-400 mb-1">Group (optional)</label>
                                <select
                                    value={maintForm.group_id}
                                    onChange={(e) => setMaintForm(prev => ({ ...prev, group_id: e.target.value, server_id: '' }))}
                                    className="w-full px-4 py-2 bg-slate-700 border border-slate-600 rounded-lg text-slate-100 focus:ring-2 focus:ring-cyan-500"
                                >
                                    <option value="">None</option>
                                    {groups.map(g => (
                                        <option key={g.id} value={String(g.id)}>{g.name}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div>
                            <label className="block text-sm text-slate-400 mb-1">Title</label>
                            <input
                                type="text"
                                value={maintForm.title}
                                onChange={(e) => setMaintForm(prev => ({ ...prev, title: e.target.value }))}
                                className="w-full px-4 py-2 bg-slate-700 border border-slate-600 rounded-lg text-slate-100 focus:ring-2 focus:ring-cyan-500"
                                required
                                placeholder="Scheduled server update"
                            />
                        </div>

                        <div>
                            <label className="block text-sm text-slate-400 mb-1">Notes (optional)</label>
                            <textarea
                                value={maintForm.notes}
                                onChange={(e) => setMaintForm(prev => ({ ...prev, notes: e.target.value }))}
                                className="w-full px-4 py-2 bg-slate-700 border border-slate-600 rounded-lg text-slate-100 focus:ring-2 focus:ring-cyan-500 resize-y"
                                rows={2}
                                placeholder="Additional details..."
                            />
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm text-slate-400 mb-1">Start Time</label>
                                <input
                                    type="datetime-local"
                                    value={maintForm.start_time}
                                    onChange={(e) => setMaintForm(prev => ({ ...prev, start_time: e.target.value }))}
                                    className="w-full px-4 py-2 bg-slate-700 border border-slate-600 rounded-lg text-slate-100 focus:ring-2 focus:ring-cyan-500"
                                    required
                                />
                            </div>
                            <div>
                                <label className="block text-sm text-slate-400 mb-1">End Time</label>
                                <input
                                    type="datetime-local"
                                    value={maintForm.end_time}
                                    onChange={(e) => setMaintForm(prev => ({ ...prev, end_time: e.target.value }))}
                                    className="w-full px-4 py-2 bg-slate-700 border border-slate-600 rounded-lg text-slate-100 focus:ring-2 focus:ring-cyan-500"
                                    required
                                />
                            </div>
                        </div>

                        <div className="flex gap-3 pt-2">
                            <button
                                type="submit"
                                disabled={submittingMaintenance}
                                className="px-4 py-2 bg-gradient-to-r from-cyan-500 to-emerald-500 text-white font-semibold rounded-lg hover:from-cyan-400 hover:to-emerald-400 transition-all disabled:opacity-50"
                            >
                                {submittingMaintenance ? 'Saving...' : editingMaintenance ? 'Update Window' : 'Create Window'}
                            </button>
                            <button
                                type="button"
                                onClick={() => setShowMaintenanceForm(false)}
                                className="px-4 py-2 bg-slate-600 text-slate-300 rounded-lg hover:bg-slate-500 transition-colors"
                            >
                                Cancel
                            </button>
                        </div>
                    </form>
                )}

                {maintenanceWindows.length === 0 ? (
                    <div className="text-center py-8">
                        <p className="text-slate-400">No maintenance windows scheduled</p>
                    </div>
                ) : (
                    <div className="space-y-3">
                        {maintenanceWindows.map(mw => (
                            <div
                                key={mw.id}
                                className="flex items-center justify-between p-4 bg-slate-700/50 rounded-lg border border-slate-600"
                            >
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2 mb-1">
                                        <span className="font-medium text-slate-100">{mw.title}</span>
                                        {getMaintenanceStatusBadge(mw.status)}
                                    </div>
                                    <p className="text-sm text-slate-400">
                                        {mw.server_name && <>Server: {mw.server_name}</>}
                                        {mw.group_name && <>Group: {mw.group_name}</>}
                                        {!mw.server_name && !mw.group_name && <>All servers</>}
                                    </p>
                                    <p className="text-xs text-slate-500 mt-1">
                                        {new Date(mw.start_time).toLocaleString()} &mdash; {new Date(mw.end_time).toLocaleString()}
                                    </p>
                                    {mw.notes && <p className="text-xs text-slate-500 mt-1">{mw.notes}</p>}
                                </div>
                                <div className="flex items-center gap-2 ml-4">
                                    <button
                                        onClick={() => openMaintenanceForm(mw)}
                                        className="px-3 py-1 bg-slate-600 text-slate-300 hover:bg-slate-500 rounded-lg text-sm transition-colors"
                                    >
                                        Edit
                                    </button>
                                    <button
                                        onClick={() => deleteMaintenance(mw.id)}
                                        className="px-3 py-1 bg-red-500/20 text-red-400 hover:bg-red-500/30 rounded-lg text-sm transition-colors"
                                    >
                                        Delete
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </Card>

            {/* Webhook Endpoints Section */}
            <Card>
                <div className="flex items-center justify-between mb-4">
                    <h2 className="text-xl font-semibold text-slate-100">Webhook Endpoints</h2>
                    <button
                        onClick={() => openWebhookForm()}
                        className="px-4 py-2 bg-gradient-to-r from-cyan-500 to-emerald-500 text-white font-semibold rounded-lg hover:from-cyan-400 hover:to-emerald-400 transition-all text-sm"
                    >
                        Add Webhook
                    </button>
                </div>

                {/* Webhook Form */}
                {showWebhookForm && (
                    <form onSubmit={handleWebhookSubmit} className="mb-6 p-4 bg-slate-800/50 border border-slate-700 rounded-lg space-y-4">
                        <h3 className="text-lg font-medium text-slate-100">
                            {editingWebhook ? 'Edit Webhook' : 'Add Webhook'}
                        </h3>

                        <div>
                            <label className="block text-sm text-slate-400 mb-1">Name</label>
                            <input
                                type="text"
                                value={webhookForm.name}
                                onChange={(e) => setWebhookForm(prev => ({ ...prev, name: e.target.value }))}
                                className="w-full px-4 py-2 bg-slate-700 border border-slate-600 rounded-lg text-slate-100 focus:ring-2 focus:ring-cyan-500"
                                required
                                placeholder="My Webhook"
                            />
                        </div>

                        <div>
                            <label className="block text-sm text-slate-400 mb-1">URL</label>
                            <input
                                type="url"
                                value={webhookForm.url}
                                onChange={(e) => setWebhookForm(prev => ({ ...prev, url: e.target.value }))}
                                className="w-full px-4 py-2 bg-slate-700 border border-slate-600 rounded-lg text-slate-100 focus:ring-2 focus:ring-cyan-500"
                                required
                                placeholder="https://example.com/webhook"
                            />
                        </div>

                        {/* Custom Headers */}
                        <div>
                            <div className="flex items-center justify-between mb-2">
                                <label className="block text-sm text-slate-400">Custom Headers</label>
                                <button
                                    type="button"
                                    onClick={addHeaderPair}
                                    className="text-xs text-cyan-400 hover:text-cyan-300"
                                >
                                    + Add Header
                                </button>
                            </div>
                            {webhookForm.headers.map((h, i) => (
                                <div key={i} className="flex gap-2 mb-2">
                                    <input
                                        type="text"
                                        value={h.key}
                                        onChange={(e) => updateHeaderPair(i, 'key', e.target.value)}
                                        className="flex-1 px-3 py-1.5 bg-slate-700 border border-slate-600 rounded-lg text-slate-100 text-sm focus:ring-2 focus:ring-cyan-500"
                                        placeholder="Header name"
                                    />
                                    <input
                                        type="text"
                                        value={h.value}
                                        onChange={(e) => updateHeaderPair(i, 'value', e.target.value)}
                                        className="flex-1 px-3 py-1.5 bg-slate-700 border border-slate-600 rounded-lg text-slate-100 text-sm focus:ring-2 focus:ring-cyan-500"
                                        placeholder="Value"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => removeHeaderPair(i)}
                                        className="px-2 py-1.5 text-red-400 hover:text-red-300 text-sm"
                                    >
                                        &times;
                                    </button>
                                </div>
                            ))}
                        </div>

                        {/* Alert Types */}
                        <div>
                            <label className="block text-sm text-slate-400 mb-2">Alert Types</label>
                            <div className="space-y-2">
                                <label className="flex items-center gap-2 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={webhookForm.all_types}
                                        onChange={(e) => setWebhookForm(prev => ({
                                            ...prev,
                                            all_types: e.target.checked,
                                            alert_types: e.target.checked ? ALL_ALERT_TYPES : prev.alert_types,
                                        }))}
                                        className="w-4 h-4 rounded border-slate-600 bg-slate-700 text-cyan-500 focus:ring-cyan-500"
                                    />
                                    <span className="text-sm text-slate-300">All types</span>
                                </label>
                                {!webhookForm.all_types && (
                                    <div className="ml-6 space-y-1">
                                        {ALL_ALERT_TYPES.map(type => (
                                            <label key={type} className="flex items-center gap-2 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={webhookForm.alert_types.includes(type)}
                                                    onChange={() => toggleAlertType(type)}
                                                    className="w-4 h-4 rounded border-slate-600 bg-slate-700 text-cyan-500 focus:ring-cyan-500"
                                                />
                                                <span className="text-sm text-slate-300">{alertTypeLabels[type] || type}</span>
                                            </label>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="flex gap-3 pt-2">
                            <button
                                type="submit"
                                disabled={submittingWebhook}
                                className="px-4 py-2 bg-gradient-to-r from-cyan-500 to-emerald-500 text-white font-semibold rounded-lg hover:from-cyan-400 hover:to-emerald-400 transition-all disabled:opacity-50"
                            >
                                {submittingWebhook ? 'Saving...' : editingWebhook ? 'Update Webhook' : 'Create Webhook'}
                            </button>
                            <button
                                type="button"
                                onClick={() => setShowWebhookForm(false)}
                                className="px-4 py-2 bg-slate-600 text-slate-300 rounded-lg hover:bg-slate-500 transition-colors"
                            >
                                Cancel
                            </button>
                        </div>
                    </form>
                )}

                {webhookEndpoints.length === 0 ? (
                    <div className="text-center py-8">
                        <p className="text-slate-400">No webhook endpoints configured</p>
                    </div>
                ) : (
                    <div className="space-y-3">
                        {webhookEndpoints.map(wh => (
                            <div
                                key={wh.id}
                                className="p-4 bg-slate-700/50 rounded-lg border border-slate-600"
                            >
                                <div className="flex items-center justify-between">
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 mb-1">
                                            <span className="font-medium text-slate-100">{wh.name}</span>
                                            <span className={`px-2 py-0.5 text-xs font-medium rounded-full ${
                                                wh.enabled ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-500/20 text-slate-400'
                                            }`}>
                                                {wh.enabled ? 'Active' : 'Disabled'}
                                            </span>
                                        </div>
                                        <p className="text-sm text-slate-400 truncate">{wh.url}</p>
                                        <p className="text-xs text-slate-500 mt-1">
                                            Types: {wh.alert_types?.length === ALL_ALERT_TYPES.length || !wh.alert_types?.length ? 'All' : wh.alert_types.map(t => alertTypeLabels[t] || t).join(', ')}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2 ml-4 flex-shrink-0">
                                        <button
                                            onClick={() => toggleWebhook(wh.id, !wh.enabled)}
                                            className={`px-3 py-1 rounded-lg text-sm font-medium transition-colors ${
                                                wh.enabled
                                                    ? 'bg-slate-600 text-slate-300 hover:bg-slate-500'
                                                    : 'bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30'
                                            }`}
                                        >
                                            {wh.enabled ? 'Disable' : 'Enable'}
                                        </button>
                                        <button
                                            onClick={() => openWebhookForm(wh)}
                                            className="px-3 py-1 bg-slate-600 text-slate-300 hover:bg-slate-500 rounded-lg text-sm transition-colors"
                                        >
                                            Edit
                                        </button>
                                        <button
                                            onClick={() => testWebhook(wh.id)}
                                            disabled={testingWebhookId === wh.id}
                                            className="px-3 py-1 bg-cyan-500/20 text-cyan-400 hover:bg-cyan-500/30 rounded-lg text-sm transition-colors disabled:opacity-50"
                                        >
                                            {testingWebhookId === wh.id ? 'Testing...' : 'Test'}
                                        </button>
                                        <button
                                            onClick={() => deleteWebhook(wh.id)}
                                            className="px-3 py-1 bg-red-500/20 text-red-400 hover:bg-red-500/30 rounded-lg text-sm transition-colors"
                                        >
                                            Delete
                                        </button>
                                    </div>
                                </div>
                                {webhookTestResult[wh.id] && (
                                    <div className={`mt-2 text-sm px-3 py-1.5 rounded ${
                                        webhookTestResult[wh.id].success
                                            ? 'bg-emerald-500/10 text-emerald-400'
                                            : 'bg-red-500/10 text-red-400'
                                    }`}>
                                        {webhookTestResult[wh.id].message}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </Card>
        </div>
    );
}
