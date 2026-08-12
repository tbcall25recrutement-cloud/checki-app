let currentResults = [];

document.getElementById('checkBtn').addEventListener('click', checkHosts);
document.getElementById('clearBtn').addEventListener('click', clearInput);
document.getElementById('exportBtn').addEventListener('click', exportCSV);
document.getElementById('historyBtn').addEventListener('click', showHistory);

// Ctrl+Enter pour lancer le check
document.getElementById('hostInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.ctrlKey) {
        checkHosts();
    }
});

async function checkHosts() {
    const textarea = document.getElementById('hostInput');
    const hosts = textarea.value.split('\n').filter(h => h.trim() !== '');
    
    if (hosts.length === 0) {
        showNotification('⚠️ Veuillez entrer au moins un hôte (IP ou domaine)', 'warning');
        return;
    }

    const btn = document.getElementById('checkBtn');
    btn.disabled = true;
    btn.textContent = '⏳ Vérification...';

    showProgress(true);

    try {
        const response = await fetch('/check', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ hosts: hosts })
        });
        
        if (!response.ok) throw new Error('Erreur réseau');
        
        const data = await response.json();
        currentResults = data.results;

        // Mettre à jour l'UI
        updateStats(data);
        updateResults(data.results);
        
        document.getElementById('actions').style.display = 'flex';
        
        showNotification(`✅ Check terminé ! ${data.online}/${data.total} en ligne`, 'success');
    } catch (error) {
        showNotification('❌ Erreur : ' + error.message, 'error');
        console.error(error);
    } finally {
        btn.disabled = false;
        btn.textContent = '🚀 Vérifier';
        showProgress(false);
    }
}

function updateStats(data) {
    document.getElementById('stats').style.display = 'grid';
    document.getElementById('total').textContent = data.total;
    document.getElementById('online').textContent = data.online;
    document.getElementById('offline').textContent = data.offline;
    document.getElementById('percentage').textContent = data.percentage + '%';
    
    // Animation des stats
    animateNumber('total', data.total);
    animateNumber('online', data.online);
    animateNumber('offline', data.offline);
}

function animateNumber(id, target) {
    const el = document.getElementById(id);
    const current = parseInt(el.textContent) || 0;
    const diff = target - current;
    const steps = 20;
    let step = 0;
    
    const interval = setInterval(() => {
        step++;
        const value = current + (diff * (step / steps));
        el.textContent = Math.round(value);
        if (step >= steps) {
            el.textContent = target;
            clearInterval(interval);
        }
    }, 30);
}

function updateResults(results) {
    const resultsDiv = document.getElementById('results');
    
    if (results.length === 0) {
        resultsDiv.innerHTML = '<div class="placeholder">Aucun résultat</div>';
        return;
    }
    
    let html = '';
    results.forEach(item => {
        const statusClass = item.online ? 'status-online' : 'status-offline';
        const statusText = item.online ? '✅ En ligne' : '❌ Hors ligne';
        const ipsDisplay = item.ips && item.ips.length > 0 ? item.ips.join(', ') : 'N/A';
        const errorDisplay = item.error ? `<span style="color:#f87171;font-size:12px;">${item.error}</span>` : '';
        
        html += `
            <div class="result-item">
                <div>
                    <span class="host">${item.host}</span>
                    <span class="type">${item.type}</span>
                    <span class="ips">${ipsDisplay}</span>
                    ${errorDisplay}
                </div>
                <span class="${statusClass}">${statusText}</span>
            </div>
        `;
    });
    
    resultsDiv.innerHTML = html;
}

function showProgress(show) {
    const container = document.getElementById('progressContainer');
    if (show) {
        container.style.display = 'block';
        document.getElementById('progressBar').style.width = '0%';
        document.getElementById('progressText').textContent = '0%';
        
        // Simuler la progression
        let progress = 0;
        const interval = setInterval(() => {
            progress += Math.random() * 10;
            if (progress > 90) progress = 90;
            document.getElementById('progressBar').style.width = progress + '%';
            document.getElementById('progressText').textContent = Math.round(progress) + '%';
        }, 200);
        
        // Stocker l'interval pour le nettoyer
        container.dataset.interval = interval;
    } else {
        clearInterval(parseInt(container.dataset.interval));
        document.getElementById('progressBar').style.width = '100%';
        document.getElementById('progressText').textContent = '100%';
        setTimeout(() => {
            container.style.display = 'none';
        }, 500);
    }
}

function clearInput() {
    document.getElementById('hostInput').value = '';
    document.getElementById('results').innerHTML = '<div class="placeholder">📋 Les résultats apparaîtront ici</div>';
    document.getElementById('stats').style.display = 'none';
    document.getElementById('actions').style.display = 'none';
    currentResults = [];
}

async function exportCSV() {
    if (currentResults.length === 0) {
        showNotification('⚠️ Aucun résultat à exporter', 'warning');
        return;
    }
    
    try {
        const response = await fetch('/export', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ results: currentResults })
        });
        
        const data = await response.json();
        if (data.error) throw new Error(data.error);
        
        // Télécharger le fichier
        const blob = new Blob([data.csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = data.filename;
        a.click();
        URL.revokeObjectURL(url);
        
        showNotification('✅ Export CSV réussi !', 'success');
    } catch (error) {
        showNotification('❌ Erreur export : ' + error.message, 'error');
    }
}

async function showHistory() {
    try {
        const response = await fetch('/history');
        const history = await response.json();
        
        const modal = document.getElementById('historyModal');
        const list = document.getElementById('historyList');
        
        if (history.length === 0) {
            list.innerHTML = '<p style="text-align:center;color:#94a3b8;">Aucun historique</p>';
        } else {
            let html = '';
            history.slice().reverse().forEach(item => {
                const date = new Date(item.timestamp);
                const dateStr = date.toLocaleString('fr-FR');
                const hostsStr = item.hosts.slice(0, 5).join(', ') + (item.hosts.length > 5 ? ` ... (+${item.hosts.length - 5})` : '');
                
                html += `
                    <div class="history-item">
                        <div class="timestamp">📅 ${dateStr}</div>
                        <div class="hosts">${hostsStr}</div>
                        <div class="stats-small">
                            <span class="online">✅ ${item.online}</span>
                            <span class="offline">❌ ${item.offline}</span>
                            <span>📊 ${Math.round((item.online / item.total) * 100)}%</span>
                            <button onclick="deleteHistory('${item.timestamp}')" class="btn-danger" style="padding:2px 10px;font-size:11px;">🗑️</button>
                        </div>
                    </div>
                `;
            });
            list.innerHTML = html;
        }
        
        modal.style.display = 'flex';
    } catch (error) {
        showNotification('❌ Erreur historique : ' + error.message, 'error');
    }
}

async function deleteHistory(timestamp) {
    if (!confirm('Supprimer cette entrée d\'historique ?')) return;
    
    try {
        await fetch(`/history/${timestamp}`, { method: 'DELETE' });
        showHistory(); // Rafraîchir
        showNotification('✅ Historique supprimé', 'success');
    } catch (error) {
        showNotification('❌ Erreur suppression : ' + error.message, 'error');
    }
}

// Fermer le modal
document.querySelector('.close').addEventListener('click', () => {
    document.getElementById('historyModal').style.display = 'none';
});

window.addEventListener('click', (e) => {
    if (e.target === document.getElementById('historyModal')) {
        document.getElementById('historyModal').style.display = 'none';
    }
});

// Notification system
function showNotification(message, type = 'info') {
    const colors = {
        success: '#4ade80',
        error: '#f87171',
        warning: '#fbbf24',
        info: '#60a5fa'
    };
    
    const notification = document.createElement('div');
    notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        padding: 15px 25px;
        background: #1e293b;
        color: white;
        border-left: 5px solid ${colors[type] || '#60a5fa'};
        border-radius: 10px;
        box-shadow: 0 10px 30px rgba(0,0,0,0.5);
        z-index: 10000;
        animation: slideIn 0.3s ease;
        max-width: 400px;
    `;
    notification.textContent = message;
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.style.animation = 'slideOut 0.3s ease';
        setTimeout(() => notification.remove(), 300);
    }, 4000);
}

// Ajouter les animations CSS
const style = document.createElement('style');
style.textContent = `
    @keyframes slideIn {
        from { transform: translateX(100%); opacity: 0; }
        to { transform: translateX(0); opacity: 1; }
    }
    @keyframes slideOut {
        from { transform: translateX(0); opacity: 1; }
        to { transform: translateX(100%); opacity: 0; }
    }
`;
document.head.appendChild(style);