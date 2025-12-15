from flask import Flask, render_template, request, jsonify, send_from_directory, redirect, url_for, session
import os
import json
import shutil
from datetime import datetime, timedelta
import mimetypes
from werkzeug.utils import secure_filename
import zipfile
import stat
import psutil  # For system monitoring
from pathlib import Path
import hashlib
import secrets
from functools import wraps

app = Flask(__name__)
app.config['SECRET_KEY'] = 'stack_panel_secret_key_2025'
app.config['MAX_CONTENT_LENGTH'] = 100 * 1024 * 1024  # 100MB max file size

# Configuration
UPLOAD_FOLDER = os.path.abspath('/tmp/stack_panel_files')  # Use a safer default directory
if not os.path.exists(UPLOAD_FOLDER):
    os.makedirs(UPLOAD_FOLDER, exist_ok=True)

ALLOWED_EXTENSIONS = {'txt', 'pdf', 'png', 'jpg', 'jpeg', 'gif', 'zip', 'rar', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'mp4', 'avi', 'mov', 'mp3', 'wav', 'py', 'js', 'html', 'css', 'json', 'xml'}

app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER

# Authentication configuration
USERS_FILE = 'users.json'
DEFAULT_ADMIN_USER = 'admin'
DEFAULT_ADMIN_PASSWORD = 'stackpanel2025'  # This should be changed after first login

def init_users():
    """Initialize users file with default admin user if it doesn't exist"""
    if not os.path.exists(USERS_FILE):
        # Create default admin user with hashed password
        salt = secrets.token_hex(16)
        password_hash = hashlib.pbkdf2_hmac('sha256', DEFAULT_ADMIN_PASSWORD.encode('utf-8'), salt.encode('utf-8'), 100000)
        users = {
            DEFAULT_ADMIN_USER: {
                'password_hash': password_hash.hex(),
                'salt': salt,
                'created_at': datetime.now().isoformat()
            }
        }
        with open(USERS_FILE, 'w') as f:
            json.dump(users, f)

def hash_password(password, salt):
    """Hash a password with the given salt"""
    return hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), salt.encode('utf-8'), 100000).hex()

def verify_user(username, password):
    """Verify username and password"""
    try:
        with open(USERS_FILE, 'r') as f:
            users = json.load(f)
        
        if username not in users:
            return False
        
        stored_hash = users[username]['password_hash']
        salt = users[username]['salt']
        password_hash = hash_password(password, salt)
        
        return password_hash == stored_hash
    except:
        return False

def login_required(f):
    """Decorator to require login for certain routes"""
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if 'username' not in session:
            return jsonify({'error': 'Authentication required'}), 401
        return f(*args, **kwargs)
    return decorated_function

# Initialize users on startup
init_users()

def allowed_file(filename):
    return '.' in filename and \
           filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

def get_file_info(filepath):
    """Get detailed information about a file"""
    try:
        stat_info = os.stat(filepath)
        size = stat_info.st_size
        modified = datetime.fromtimestamp(stat_info.st_mtime).strftime('%Y-%m-%d %H:%M:%S')
        created = datetime.fromtimestamp(stat_info.st_ctime).strftime('%Y-%m-%d %H:%M:%S')
        
        # Determine if it's a file or directory
        is_dir = os.path.isdir(filepath)
        
        # Get mime type for files
        mime_type = 'directory' if is_dir else mimetypes.guess_type(filepath)[0] or 'application/octet-stream'
        
        return {
            'name': os.path.basename(filepath),
            'size': size,
            'modified': modified,
            'created': created,
            'is_dir': is_dir,
            'mime_type': mime_type,
            'path': filepath
        }
    except Exception as e:
        return None

@app.route('/')
def index():
    if 'username' not in session:
        return redirect('/login')
    return render_template('index.html')

@app.route('/login', methods=['GET', 'POST'])
def login():
    if request.method == 'POST':
        data = request.get_json()
        username = data.get('username', '')
        password = data.get('password', '')
        
        if verify_user(username, password):
            session['username'] = username
            session.permanent = True  # Session will last for the duration specified
            app.permanent_session_lifetime = timedelta(hours=24)  # 24 hour session
            return jsonify({'success': True})
        else:
            return jsonify({'error': 'Invalid credentials'}), 401
    
    # For GET request, return login page
    return render_template('login.html')

@app.route('/logout')
def logout():
    session.pop('username', None)
    return redirect('/login')

@app.route('/api/change-password', methods=['POST'])
@login_required
def change_password():
    data = request.get_json()
    old_password = data.get('old_password', '')
    new_password = data.get('new_password', '')
    
    if not old_password or not new_password:
        return jsonify({'error': 'Old and new passwords are required'}), 400
    
    # Verify old password
    username = session['username']
    with open(USERS_FILE, 'r') as f:
        users = json.load(f)
    
    if username not in users:
        return jsonify({'error': 'User not found'}), 404
    
    stored_hash = users[username]['password_hash']
    salt = users[username]['salt']
    old_password_hash = hash_password(old_password, salt)
    
    if old_password_hash != stored_hash:
        return jsonify({'error': 'Old password is incorrect'}), 400
    
    # Update password
    new_salt = secrets.token_hex(16)
    new_password_hash = hash_password(new_password, new_salt)
    
    users[username]['password_hash'] = new_password_hash
    users[username]['salt'] = new_salt
    
    with open(USERS_FILE, 'w') as f:
        json.dump(users, f)
    
    return jsonify({'message': 'Password changed successfully'})

@app.route('/api/users', methods=['GET', 'POST'])
@login_required
def manage_users():
    # Only admin can manage users
    if session['username'] != DEFAULT_ADMIN_USER:
        return jsonify({'error': 'Access denied'}), 403
    
    if request.method == 'GET':
        with open(USERS_FILE, 'r') as f:
            users = json.load(f)
        return jsonify({'users': list(users.keys())})
    
    elif request.method == 'POST':
        data = request.get_json()
        username = data.get('username', '')
        password = data.get('password', '')
        
        if not username or not password:
            return jsonify({'error': 'Username and password are required'}), 400
        
        with open(USERS_FILE, 'r') as f:
            users = json.load(f)
        
        if username in users:
            return jsonify({'error': 'User already exists'}), 400
        
        salt = secrets.token_hex(16)
        password_hash = hash_password(password, salt)
        
        users[username] = {
            'password_hash': password_hash,
            'salt': salt,
            'created_at': datetime.now().isoformat()
        }
        
        with open(USERS_FILE, 'w') as f:
            json.dump(users, f)
        
        return jsonify({'message': 'User created successfully'})

@app.route('/api/files')
@login_required
def list_files():
    path = request.args.get('path', '/')
    # Security: prevent directory traversal
    safe_path = os.path.normpath(path).replace('\\', '/')
    
    # Ensure the path starts with the allowed base directory
    if not safe_path.startswith(UPLOAD_FOLDER):
        safe_path = UPLOAD_FOLDER
    
    try:
        files = []
        for item in os.listdir(safe_path):
            item_path = os.path.join(safe_path, item)
            if os.path.basename(item_path).startswith('.') and not request.args.get('show_hidden'):
                continue  # Skip hidden files unless explicitly requested
            
            file_info = get_file_info(item_path)
            if file_info:
                files.append(file_info)
        
        # Sort: directories first, then files, both alphabetically
        files.sort(key=lambda x: (not x['is_dir'], x['name'].lower()))
        
        return jsonify({
            'files': files,
            'current_path': safe_path,
            'parent_path': os.path.dirname(safe_path) if safe_path != '/' and safe_path != os.path.dirname(safe_path) else None
        })
    except PermissionError:
        return jsonify({'error': 'Permission denied'}), 403
    except FileNotFoundError:
        return jsonify({'error': 'Directory not found'}), 404
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/upload', methods=['POST'])
@login_required
def upload_file():
    if 'file' not in request.files:
        return jsonify({'error': 'No file provided'}), 400
    
    file = request.files['file']
    path = request.form.get('path', '/')
    
    if file.filename == '':
        return jsonify({'error': 'No file selected'}), 400
    
    if file and allowed_file(file.filename):
        filename = secure_filename(file.filename)
        target_path = os.path.join(path, filename)
        
        try:
            file.save(target_path)
            return jsonify({'message': 'File uploaded successfully', 'file': get_file_info(target_path)})
        except Exception as e:
            return jsonify({'error': str(e)}), 500
    else:
        return jsonify({'error': 'File type not allowed'}), 400

@app.route('/api/create_folder', methods=['POST'])
@login_required
def create_folder():
    data = request.get_json()
    path = data.get('path', '/')
    name = data.get('name', '')
    
    if not name:
        return jsonify({'error': 'Folder name is required'}), 400
    
    folder_path = os.path.join(path, name)
    
    try:
        os.makedirs(folder_path, exist_ok=True)
        return jsonify({'message': 'Folder created successfully', 'folder': get_file_info(folder_path)})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/delete', methods=['POST'])
@login_required
def delete_item():
    data = request.get_json()
    path = data.get('path', '')
    
    if not path:
        return jsonify({'error': 'Path is required'}), 400
    
    try:
        if os.path.isdir(path):
            shutil.rmtree(path)
        else:
            os.remove(path)
        return jsonify({'message': 'Item deleted successfully'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/rename', methods=['POST'])
@login_required
def rename_item():
    data = request.get_json()
    old_path = data.get('old_path', '')
    new_name = data.get('new_name', '')
    
    if not old_path or not new_name:
        return jsonify({'error': 'Old path and new name are required'}), 400
    
    # Get the directory of the item
    dir_path = os.path.dirname(old_path)
    new_path = os.path.join(dir_path, new_name)
    
    try:
        os.rename(old_path, new_path)
        return jsonify({'message': 'Item renamed successfully', 'new_path': new_path})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/download/<path:filename>')
@login_required
def download_file(filename):
    # Security: prevent directory traversal
    safe_path = os.path.normpath(filename).replace('\\', '/')
    
    if not safe_path.startswith(UPLOAD_FOLDER):
        return jsonify({'error': 'Access denied'}), 403
    
    directory = os.path.dirname(safe_path)
    filename_only = os.path.basename(safe_path)
    
    return send_from_directory(directory, filename_only, as_attachment=True)

@app.route('/api/preview/<path:filepath>')
@login_required
def preview_file(filepath):
    # Security: prevent directory traversal
    safe_path = os.path.normpath(filepath).replace('\\', '/')
    
    if not safe_path.startswith(UPLOAD_FOLDER):
        return jsonify({'error': 'Access denied'}), 403
    
    try:
        # Only allow previewing certain file types
        mime_type, _ = mimetypes.guess_type(safe_path)
        
        if mime_type and (mime_type.startswith('image/') or 
                         mime_type.startswith('text/') or 
                         mime_type in ['application/json', 'application/xml']):
            
            with open(safe_path, 'r', encoding='utf-8', errors='ignore') as f:
                content = f.read(5000)  # Limit preview to first 5000 chars
                
            return jsonify({
                'content': content,
                'mime_type': mime_type,
                'name': os.path.basename(safe_path)
            })
        else:
            return jsonify({'error': 'Preview not supported for this file type'}), 400
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/compress', methods=['POST'])
@login_required
def compress_files():
    data = request.get_json()
    paths = data.get('paths', [])
    destination = data.get('destination', '/')
    archive_name = data.get('archive_name', 'archive.zip')
    
    if not paths or not destination:
        return jsonify({'error': 'Paths and destination are required'}), 400
    
    archive_path = os.path.join(destination, archive_name)
    
    try:
        with zipfile.ZipFile(archive_path, 'w') as zipf:
            for path in paths:
                if os.path.isfile(path):
                    # Add file directly
                    zipf.write(path, os.path.basename(path))
                elif os.path.isdir(path):
                    # Add directory recursively
                    for root, dirs, files in os.walk(path):
                        for file in files:
                            file_path = os.path.join(root, file)
                            arcname = os.path.relpath(file_path, os.path.dirname(path))
                            zipf.write(file_path, arcname)
        
        return jsonify({'message': 'Files compressed successfully', 'archive': get_file_info(archive_path)})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/server-info')
@login_required
def server_info():
    """Get server system information"""
    try:
        # Get CPU usage
        cpu_percent = psutil.cpu_percent(interval=1)
        
        # Get memory usage
        memory = psutil.virtual_memory()
        memory_percent = memory.percent
        
        # Get disk usage for the upload folder
        disk_usage = psutil.disk_usage(UPLOAD_FOLDER)
        disk_percent = int((disk_usage.used / disk_usage.total) * 100)
        
        return jsonify({
            'cpu': f"{cpu_percent}%",
            'memory': f"{memory_percent}%",
            'disk': f"{disk_percent}%",
            'total_disk': f"{disk_usage.total / (1024**3):.2f} GB",
            'used_disk': f"{disk_usage.used / (1024**3):.2f} GB",
            'free_disk': f"{disk_usage.free / (1024**3):.2f} GB"
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/search', methods=['GET'])
@login_required
def search_files():
    """Search for files by name in a given directory"""
    query = request.args.get('q', '')
    path = request.args.get('path', '/')
    
    if not query:
        return jsonify({'error': 'Search query is required'}), 400
    
    # Security: prevent directory traversal
    safe_path = os.path.normpath(path).replace('\\', '/')
    if not safe_path.startswith(UPLOAD_FOLDER):
        safe_path = UPLOAD_FOLDER
    
    try:
        results = []
        for root, dirs, files in os.walk(safe_path):
            # Limit depth to prevent performance issues
            if root[len(UPLOAD_FOLDER):].count(os.sep) > 5:
                del dirs[:]  # Clear dirs list to prevent going deeper
                continue
                
            for name in dirs + files:
                if query.lower() in name.lower():
                    item_path = os.path.join(root, name)
                    file_info = get_file_info(item_path)
                    if file_info:
                        results.append(file_info)
                        
                    # Limit results to prevent performance issues
                    if len(results) >= 100:
                        break
            if len(results) >= 100:
                break
        
        return jsonify({
            'results': results,
            'query': query,
            'path': safe_path
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/move', methods=['POST'])
@login_required
def move_items():
    """Move files or directories to a new location"""
    data = request.get_json()
    source_paths = data.get('source_paths', [])  # Support multiple items
    destination = data.get('destination', '')
    
    if not source_paths or not destination:
        return jsonify({'error': 'Source paths and destination are required'}), 400
    
    try:
        for source_path in source_paths:
            # Security: prevent directory traversal
            safe_source = os.path.normpath(source_path).replace('\\', '/')
            safe_dest = os.path.normpath(destination).replace('\\', '/')
            
            if not (safe_source.startswith(UPLOAD_FOLDER) and safe_dest.startswith(UPLOAD_FOLDER)):
                return jsonify({'error': 'Invalid path'}), 400
            
            dest_path = os.path.join(safe_dest, os.path.basename(safe_source))
            
            # Check if destination already exists
            if os.path.exists(dest_path):
                return jsonify({'error': f'Destination already exists: {dest_path}'}), 400
            
            shutil.move(safe_source, dest_path)
        
        return jsonify({'message': 'Items moved successfully'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/copy', methods=['POST'])
@login_required
def copy_items():
    """Copy files or directories to a new location"""
    data = request.get_json()
    source_paths = data.get('source_paths', [])  # Support multiple items
    destination = data.get('destination', '')
    
    if not source_paths or not destination:
        return jsonify({'error': 'Source paths and destination are required'}), 400
    
    try:
        for source_path in source_paths:
            # Security: prevent directory traversal
            safe_source = os.path.normpath(source_path).replace('\\', '/')
            safe_dest = os.path.normpath(destination).replace('\\', '/')
            
            if not (safe_source.startswith(UPLOAD_FOLDER) and safe_dest.startswith(UPLOAD_FOLDER)):
                return jsonify({'error': 'Invalid path'}), 400
            
            dest_path = os.path.join(safe_dest, os.path.basename(safe_source))
            
            # Check if destination already exists
            if os.path.exists(dest_path):
                return jsonify({'error': f'Destination already exists: {dest_path}'}), 400
            
            if os.path.isdir(safe_source):
                shutil.copytree(safe_source, dest_path)
            else:
                shutil.copy2(safe_source, dest_path)
        
        return jsonify({'message': 'Items copied successfully'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/permissions', methods=['GET', 'POST'])
@login_required
def manage_permissions():
    """Get or set file/directory permissions"""
    if request.method == 'GET':
        path = request.args.get('path', '')
        if not path:
            return jsonify({'error': 'Path is required'}), 400
        
        # Security: prevent directory traversal
        safe_path = os.path.normpath(path).replace('\\', '/')
        if not safe_path.startswith(UPLOAD_FOLDER):
            return jsonify({'error': 'Invalid path'}), 400
        
        try:
            mode = os.stat(safe_path).st_mode
            permissions = {
                'readable': os.access(safe_path, os.R_OK),
                'writable': os.access(safe_path, os.W_OK),
                'executable': os.access(safe_path, os.X_OK),
                'mode': oct(mode)[-3:]
            }
            return jsonify(permissions)
        except Exception as e:
            return jsonify({'error': str(e)}), 500
    
    elif request.method == 'POST':
        data = request.get_json()
        path = data.get('path', '')
        permissions = data.get('permissions', '')  # e.g., '755', '644'
        
        if not path or not permissions:
            return jsonify({'error': 'Path and permissions are required'}), 400
        
        # Security: prevent directory traversal
        safe_path = os.path.normpath(path).replace('\\', '/')
        if not safe_path.startswith(UPLOAD_FOLDER):
            return jsonify({'error': 'Invalid path'}), 400
        
        try:
            os.chmod(safe_path, int(permissions, 8))
            return jsonify({'message': 'Permissions updated successfully'})
        except Exception as e:
            return jsonify({'error': str(e)}), 500

if __name__ == '__main__':
    app.run(debug=False, host='0.0.0.0', port=5000)