from flask import Flask, render_template, request, jsonify
import subprocess
import platform
import re
import socket
import json
import os
from datetime import datetime
import concurrent.futures
import dns.resolver  # pip install dnspython

app = Flask(__name__)
HISTORY_FILE = 'data/history.json'

# Créer le dossier data si inexistant
os.makedirs('data', exist_ok=True)

def ping_host(host):
    """Ping un hôte (IP ou domaine)"""
    param = "-n" if platform.system().lower() == "windows" else "-c"
    command = ["ping", param, "1", host]
    try:
        output = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=3)
        return output.returncode == 0
    except:
        return False

def resolve_dns(domain):
    """Résoudre un domaine en IP"""
    try:
        answers = dns.resolver.resolve(domain, 'A')
        return [str(r) for r in answers]
    except:
        return []

def check_host(host):
    """Check complet d'un hôte (IP ou domaine)"""
    result = {
        'host': host,
        'type': 'IP',
        'ips': [],
        'online': False,
        'response_time': None,
        'error': None
    }
    
    # Vérifier si c'est une IP ou un domaine
    ip_pattern = re.compile(r'^(\d{1,3}\.){3}\d{1,3}$')
    is_ip = bool(ip_pattern.match(host))
    
    if not is_ip:
        # C'est un domaine, résoudre DNS
        result['type'] = 'Domaine'
        ips = resolve_dns(host)
        if ips:
            result['ips'] = ips
            # Ping sur la première IP
            result['online'] = ping_host(ips[0])
        else:
            result['error'] = 'Résolution DNS échouée'
            result['online'] = False
    else:
        # C'est une IP directe
        result['ips'] = [host]
        result['online'] = ping_host(host)
    
    return result

def save_history(hosts, results):
    """Sauvegarder l'historique des checks"""
    history = []
    if os.path.exists(HISTORY_FILE):
        with open(HISTORY_FILE, 'r') as f:
            try:
                history = json.load(f)
            except:
                history = []
    
    entry = {
        'timestamp': datetime.now().isoformat(),
        'hosts': hosts,
        'results': results,
        'total': len(results),
        'online': sum(1 for r in results if r['online']),
        'offline': sum(1 for r in results if not r['online'])
    }
    
    history.append(entry)
    # Garder seulement les 100 derniers
    if len(history) > 100:
        history = history[-100:]
    
    with open(HISTORY_FILE, 'w') as f:
        json.dump(history, f, indent=2)

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/check', methods=['POST'])
def check():
    data = request.get_json()
    hosts = data.get('hosts', [])
    
    # Nettoyer les entrées
    hosts = [h.strip() for h in hosts if h.strip()]
    
    if not hosts:
        return jsonify({
            'total': 0,
            'online': 0,
            'offline': 0,
            'percentage': 0,
            'results': []
        })
    
    # Check en parallèle
    results = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=20) as executor:
        future_to_host = {executor.submit(check_host, host): host for host in hosts}
        for future in concurrent.futures.as_completed(future_to_host):
            result = future.result()
            results.append(result)
    
    # Statistiques
    total = len(results)
    online = sum(1 for r in results if r['online'])
    offline = total - online
    percentage = round((online / total) * 100, 2) if total > 0 else 0
    
    # Sauvegarder l'historique
    save_history(hosts, results)
    
    return jsonify({
        'total': total,
        'online': online,
        'offline': offline,
        'percentage': percentage,
        'results': results
    })

@app.route('/history', methods=['GET'])
def get_history():
    """Récupérer l'historique des checks"""
    if os.path.exists(HISTORY_FILE):
        with open(HISTORY_FILE, 'r') as f:
            try:
                history = json.load(f)
                return jsonify(history)
            except:
                return jsonify([])
    return jsonify([])

@app.route('/history/<timestamp>', methods=['DELETE'])
def delete_history(timestamp):
    """Supprimer une entrée d'historique"""
    if os.path.exists(HISTORY_FILE):
        with open(HISTORY_FILE, 'r') as f:
            try:
                history = json.load(f)
            except:
                history = []
        
        history = [h for h in history if h['timestamp'] != timestamp]
        
        with open(HISTORY_FILE, 'w') as f:
            json.dump(history, f, indent=2)
        
        return jsonify({'success': True})
    return jsonify({'success': False}), 404

@app.route('/export', methods=['POST'])
def export_results():
    """Exporter les résultats en CSV"""
    data = request.get_json()
    results = data.get('results', [])
    
    if not results:
        return jsonify({'error': 'Aucun résultat à exporter'}), 400
    
    # Créer le CSV
    import csv
    from io import StringIO
    
    output = StringIO()
    writer = csv.writer(output)
    writer.writerow(['Hôte', 'Type', 'IPs', 'Statut', 'Erreur'])
    
    for r in results:
        writer.writerow([
            r['host'],
            r['type'],
            ', '.join(r['ips']) if r['ips'] else 'N/A',
            '✅ En ligne' if r['online'] else '❌ Hors ligne',
            r.get('error', '')
        ])
    
    return jsonify({
        'csv': output.getvalue(),
        'filename': f'checki_export_{datetime.now().strftime("%Y%m%d_%H%M%S")}.csv'
    })

if __name__ == '__main__':
    app.run(debug=True, host='0.0.0.0', port=5000)
