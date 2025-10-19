from flask import Flask, render_template, request, jsonify, session
from flask_sqlalchemy import SQLAlchemy
from datetime import datetime, timedelta
import os
import time
import hashlib
import secrets

app = Flask(__name__)
app.secret_key = 'school-chat-secret-key-2024'

# Database configuration
basedir = os.path.abspath(os.path.dirname(__file__))
app.config['SQLALCHEMY_DATABASE_URI'] = f'sqlite:///{os.path.join(basedir, "school_chat.db")}'
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

db = SQLAlchemy(app)

# Store user activity
user_last_seen = {}
room_last_updates = {'general': time.time()}

class User(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(80), unique=True, nullable=False)
    password_hash = db.Column(db.String(120), nullable=False)
    display_name = db.Column(db.String(80), nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    is_online = db.Column(db.Boolean, default=False)
    last_seen = db.Column(db.DateTime, default=datetime.utcnow)

class ChatMessage(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    username = db.Column(db.String(80), nullable=False)
    message = db.Column(db.Text, nullable=False)
    timestamp = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    room = db.Column(db.String(50), nullable=False, default='general')
    
    user = db.relationship('User', backref=db.backref('messages', lazy=True))

class UserSession(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    session_token = db.Column(db.String(120), unique=True, nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    expires_at = db.Column(db.DateTime, nullable=False)
    
    user = db.relationship('User', backref=db.backref('sessions', lazy=True))

# Create tables
with app.app_context():
    db.create_all()

# Helper functions
def hash_password(password):
    return hashlib.sha256(password.encode()).hexdigest()

def generate_session_token():
    return secrets.token_urlsafe(32)

def get_current_user():
    if 'user_id' in session and 'session_token' in session:
        user_session = UserSession.query.filter_by(
            user_id=session['user_id'],
            session_token=session['session_token']
        ).first()
        
        if user_session and user_session.expires_at > datetime.utcnow():
            user = User.query.get(session['user_id'])
            if user:
                user.is_online = True
                user.last_seen = datetime.utcnow()
                user_last_seen[user.id] = time.time()
                db.session.commit()
                return user
    return None

def cleanup_inactive_users():
    """Mark users as offline if they haven't been seen in 30 seconds"""
    current_time = time.time()
    inactive_users = []
    for user_id, last_seen in user_last_seen.items():
        if current_time - last_seen > 30:
            inactive_users.append(user_id)
    
    for user_id in inactive_users:
        user = User.query.get(user_id)
        if user:
            user.is_online = False
            db.session.commit()
        user_last_seen.pop(user_id, None)

@app.route('/')
def index():
    current_user = get_current_user()
    if current_user:
        return render_template('chat.html', user=current_user)
    else:
        return render_template('login.html')

@app.route('/login', methods=['POST'])
def login():
    data = request.get_json()
    username = data.get('username', '').strip()
    password = data.get('password', '')
    
    user = User.query.filter_by(username=username).first()
    
    if user and user.password_hash == hash_password(password):
        session_token = generate_session_token()
        expires_at = datetime.utcnow() + timedelta(days=7)
        
        user_session = UserSession(
            user_id=user.id,
            session_token=session_token,
            expires_at=expires_at
        )
        
        db.session.add(user_session)
        user.is_online = True
        user.last_seen = datetime.utcnow()
        user_last_seen[user.id] = time.time()
        db.session.commit()
        
        session['user_id'] = user.id
        session['session_token'] = session_token
        
        return jsonify({
            'status': 'success',
            'message': 'Login successful',
            'user': {
                'id': user.id,
                'username': user.username,
                'display_name': user.display_name
            }
        })
    else:
        return jsonify({
            'status': 'error',
            'message': 'Invalid username or password'
        }), 401

@app.route('/register', methods=['POST'])
def register():
    try:
        data = request.get_json()
        username = data.get('username', '').strip()
        password = data.get('password', '')
        display_name = data.get('display_name', '').strip()
        
        if not username or not password or not display_name:
            return jsonify({
                'status': 'error',
                'message': 'All fields are required'
            }), 400
        
        if len(username) < 3:
            return jsonify({
                'status': 'error',
                'message': 'Username must be at least 3 characters'
            }), 400
        
        if len(password) < 6:
            return jsonify({
                'status': 'error',
                'message': 'Password must be at least 6 characters'
            }), 400
        
        if User.query.filter_by(username=username).first():
            return jsonify({
                'status': 'error',
                'message': 'Username already exists'
            }), 400
        
        new_user = User(
            username=username,
            password_hash=hash_password(password),
            display_name=display_name,
            is_online=True
        )
        
        db.session.add(new_user)
        db.session.commit()
        
        session_token = generate_session_token()
        expires_at = datetime.utcnow() + timedelta(days=7)
        
        user_session = UserSession(
            user_id=new_user.id,
            session_token=session_token,
            expires_at=expires_at
        )
        
        db.session.add(user_session)
        db.session.commit()
        
        user_last_seen[new_user.id] = time.time()
        
        session['user_id'] = new_user.id
        session['session_token'] = session_token
        
        return jsonify({
            'status': 'success',
            'message': 'Registration successful!',
            'user': {
                'id': new_user.id,
                'username': new_user.username,
                'display_name': new_user.display_name
            }
        })
        
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': f'Registration failed: {str(e)}'
        }), 500

@app.route('/send_message', methods=['POST'])
def send_message():
    current_user = get_current_user()
    if not current_user:
        return jsonify({'status': 'error', 'message': 'Not authenticated'}), 401
    
    try:
        data = request.get_json()
        message = data.get('message', '').strip()
        room = data.get('room', 'general')
        
        if message:
            new_message = ChatMessage(
                user_id=current_user.id,
                username=current_user.display_name,
                message=message,
                room=room
            )
            
            db.session.add(new_message)
            db.session.commit()
            
            room_last_updates[room] = time.time()
            
            return jsonify({
                'status': 'success',
                'message': 'Message sent successfully',
                'message_id': new_message.id
            })
        else:
            return jsonify({
                'status': 'error',
                'message': 'Message cannot be empty'
            }), 400
            
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@app.route('/get_messages')
def get_messages():
    try:
        room = request.args.get('room', 'general')
        last_message_id = request.args.get('last_id', 0, type=int)
        
        print(f"📥 Fetching messages for room: {room}, last_id: {last_message_id}")  # Debug
        
        if last_message_id > 0:
            # Get NEW messages since last_id
            messages = ChatMessage.query.filter(
                ChatMessage.room == room,
                ChatMessage.id > last_message_id
            ).order_by(ChatMessage.timestamp.asc()).all()
            print(f"🆕 Loading {len(messages)} NEW messages since ID {last_message_id}")
        else:
            # FIRST LOAD - Get ALL messages for the room
            messages = ChatMessage.query.filter_by(room=room)\
                .order_by(ChatMessage.timestamp.asc())\
                .all()
            print(f"📚 FIRST LOAD: Loading ALL {len(messages)} messages for room {room}")
        
        current_user = get_current_user()
        messages_list = []
        for msg in messages:
            messages_list.append({
                'id': msg.id,
                'user_id': msg.user_id,
                'username': msg.username,
                'message': msg.message,
                'timestamp': msg.timestamp.strftime("%H:%M"),
                'is_own': current_user and msg.user_id == current_user.id
            })
            
        print(f"📨 Sending {len(messages_list)} messages to client")  # Debug
            
        return jsonify({
            'status': 'success',
            'messages': messages_list,
            'room': room,
            'last_update': room_last_updates.get(room, 0)
        })
        
    except Exception as e:
        print(f"❌ Error loading messages: {str(e)}")  # Debug
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@app.route('/check_updates')
def check_updates():
    try:
        room = request.args.get('room', 'general')
        last_known_update = request.args.get('last_update', 0, type=float)
        
        current_update = room_last_updates.get(room, 0)
        has_updates = current_update > last_known_update
        
        return jsonify({
            'status': 'success',
            'has_updates': has_updates,
            'last_update': current_update,
            'room': room
        })
        
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@app.route('/get_online_users')
def get_online_users():
    try:
        cleanup_inactive_users()
        
        online_users = User.query.filter_by(is_online=True).all()
        users_list = [{
            'id': user.id,
            'display_name': user.display_name,
        } for user in online_users]
        
        return jsonify({
            'status': 'success',
            'users': users_list,
            'count': len(users_list)
        })
        
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@app.route('/get_user_info')
def get_user_info():
    current_user = get_current_user()
    if current_user:
        return jsonify({
            'status': 'success',
            'user': {
                'id': current_user.id,
                'username': current_user.username,
                'display_name': current_user.display_name
            }
        })
    else:
        return jsonify({'status': 'error', 'message': 'Not authenticated'}), 401

@app.route('/update_online_status', methods=['POST'])
def update_online_status():
    current_user = get_current_user()
    if current_user:
        user_last_seen[current_user.id] = time.time()
        current_user.is_online = True
        current_user.last_seen = datetime.utcnow()
        db.session.commit()
        return jsonify({'status': 'success'})
    return jsonify({'status': 'error'}), 401

@app.route('/logout', methods=['POST'])
def logout():
    current_user = get_current_user()
    if current_user:
        current_user.is_online = False
        db.session.commit()
        
        UserSession.query.filter_by(
            user_id=session['user_id'],
            session_token=session['session_token']
        ).delete()
        db.session.commit()
        
        user_last_seen.pop(current_user.id, None)
    
    session.clear()
    return jsonify({'status': 'success', 'message': 'Logged out successfully'})
    
    
@app.route('/debug_messages')
def debug_messages():
    """Debug endpoint to see all messages in database"""
    try:
        messages = ChatMessage.query.order_by(ChatMessage.timestamp.asc()).all()
        messages_list = []
        for msg in messages:
            messages_list.append({
                'id': msg.id,
                'user_id': msg.user_id,
                'username': msg.username,
                'message': msg.message,
                'room': msg.room,
                'timestamp': msg.timestamp.strftime("%Y-%m-%d %H:%M:%S")
            })
        
        return jsonify({
            'status': 'success',
            'total_messages': len(messages_list),
            'messages': messages_list
        })
        
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

if __name__ == '__main__':
    print("🚀 School Chat Server Starting...")
    print("📱 Optimized for Android WebView")
    print("🌐 Access via: http://10.252.130.82:5000")
    app.run(host='0.0.0.0', port=5000, debug=True)
