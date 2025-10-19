class SchoolChat {
    constructor() {
        this.currentRoom = 'general';
        this.user = null;
        this.lastMessageId = 0;
        this.lastUpdateTime = 0;
        this.pollingInterval = null;
        this.usersPollingInterval = null;
        
        this.initializeElements();
        this.setupEventListeners();
        this.loadUserInfo();
        this.setupTouchEvents();
        this.createBackgroundElements();
    }

    initializeElements() {
        this.messagesContainer = document.getElementById('messagesContainer');
        this.messageInput = document.getElementById('messageInput');
        this.sendButton = document.getElementById('sendButton');
        this.roomsList = document.getElementById('roomsList');
        this.usersList = document.getElementById('usersList');
        this.currentRoomElement = document.getElementById('currentRoom');
        this.onlineCountElement = document.getElementById('onlineCount');
        this.logoutBtn = document.getElementById('logoutBtn');
        this.userDisplayName = document.getElementById('userDisplayName');
        this.refreshBtn = document.getElementById('refreshBtn');
        this.refreshUsersBtn = document.getElementById('refreshUsersBtn');
        this.sidebarToggle = document.getElementById('sidebarToggle');
        this.newRoomInput = document.getElementById('newRoomInput');
        this.createRoomBtn = document.getElementById('createRoomBtn');
    }

    createBackgroundElements() {
        const background = document.querySelector('.background-elements');
        for (let i = 0; i < 5; i++) {
            const bubble = document.createElement('div');
            bubble.className = 'bubble';
            bubble.style.width = `${Math.random() * 80 + 40}px`;
            bubble.style.height = bubble.style.width;
            bubble.style.top = `${Math.random() * 100}%`;
            bubble.style.left = `${Math.random() * 100}%`;
            bubble.style.animationDelay = `${Math.random() * 20}s`;
            bubble.style.background = `rgba(${Math.random() * 100 + 100}, ${Math.random() * 100 + 100}, 241, ${Math.random() * 0.1 + 0.05})`;
            background.appendChild(bubble);
        }
    }

    setupEventListeners() {
        // Message sending
        this.sendButton.addEventListener('click', () => this.sendMessage());
        this.messageInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.sendMessage();
            }
        });

        // Refresh buttons
        this.refreshBtn.addEventListener('click', () => this.manualRefresh());
        this.refreshUsersBtn.addEventListener('click', () => this.loadOnlineUsers());

        // Logout
        this.logoutBtn.addEventListener('click', () => this.logout());

        // Room switching
        this.roomsList.addEventListener('click', (e) => {
            const roomItem = e.target.closest('.room-item');
            if (roomItem) {
                const room = roomItem.dataset.room;
                this.switchRoom(room);
            }
        });

        // Create room
        this.createRoomBtn.addEventListener('click', () => this.createRoom());
        this.newRoomInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.createRoom();
            }
        });

        // Sidebar toggle
        this.sidebarToggle.addEventListener('click', () => this.toggleSidebar());

        // Auto-update online status
        document.addEventListener('click', () => this.updateOnlineStatus());
        document.addEventListener('keypress', () => this.updateOnlineStatus());

        // Handle visibility change
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) {
                this.loadMessages();
                this.loadOnlineUsers();
                this.updateOnlineStatus();
            }
        });

        // Update send button state
        this.messageInput.addEventListener('input', () => this.updateSendButtonState());

        // Handle window resize for mobile
        window.addEventListener('resize', () => this.handleResize());
    }

    setupTouchEvents() {
        // Add touch feedback for mobile
        const touchElements = document.querySelectorAll('.room-item, .user-item, .refresh-btn, .logout-btn, .send-btn');
        touchElements.forEach(element => {
            element.style.cursor = 'pointer';
            element.addEventListener('touchstart', function() {
                this.style.transform = 'scale(0.95)';
                this.style.opacity = '0.8';
            });
            element.addEventListener('touchend', function() {
                this.style.transform = 'scale(1)';
                this.style.opacity = '1';
            });
        });
    }

    handleResize() {
        // Auto-close sidebar on mobile when switching to landscape
        if (window.innerWidth > 768) {
            document.querySelector('.sidebar').classList.remove('active');
        }
    }

    async loadUserInfo() {
        try {
            const response = await fetch('/get_user_info');
            const data = await response.json();
            
            if (data.status === 'success') {
                this.user = data.user;
                this.userDisplayName.textContent = this.user.display_name;
                console.log('✅ User loaded:', this.user.display_name);
                // Start polling after user info is loaded
                this.startSmartPolling();
                this.startUsersPolling();
                // Load initial messages
                await this.loadMessages();
            } else {
                console.error('❌ Not authenticated, redirecting to login');
                window.location.href = '/';
            }
        } catch (error) {
            console.error('❌ Error loading user info:', error);
            window.location.href = '/';
        }
    }

    async updateOnlineStatus() {
        try {
            await fetch('/update_online_status', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                }
            });
        } catch (error) {
            console.error('Error updating online status:', error);
        }
    }

    async manualRefresh() {
        this.showNotification('Refreshing chat...', 'info');
        this.refreshBtn.innerHTML = '🔄';
        this.refreshBtn.disabled = true;
        
        // Add loading animation to refresh button
        this.refreshBtn.style.animation = 'spin 1s linear infinite';
        
        // Reset lastMessageId to 0 to force reload ALL messages
        this.lastMessageId = 0;
        
        await Promise.all([
            this.loadMessages(),
            this.loadOnlineUsers(),
            this.updateOnlineStatus()
        ]);
        
        this.showNotification('Chat refreshed successfully!', 'success');
        setTimeout(() => {
            this.refreshBtn.innerHTML = '🔄 Refresh';
            this.refreshBtn.disabled = false;
            this.refreshBtn.style.animation = 'none';
        }, 1000);
    }

    startSmartPolling() {
        this.stopPolling();
        
        const smartPoll = async () => {
            if (document.hidden) {
                setTimeout(smartPoll, 5000);
                return;
            }

            try {
                const updateCheck = await fetch(`/check_updates?room=${this.currentRoom}&last_update=${this.lastUpdateTime}`);
                const updateData = await updateCheck.json();

                if (updateData.status === 'success' && updateData.has_updates) {
                    console.log('🔄 New updates detected, loading messages...');
                    await this.loadMessages();
                    this.lastUpdateTime = updateData.last_update;
                }
                
                this.pollingInterval = setTimeout(smartPoll, 2000);
                
            } catch (error) {
                console.error('Polling error:', error);
                this.pollingInterval = setTimeout(smartPoll, 5000);
            }
        };

        smartPoll();
    }

    startUsersPolling() {
        this.stopUsersPolling();
        
        const usersPoll = async () => {
            if (!document.hidden) {
                await this.loadOnlineUsers();
                await this.updateOnlineStatus();
            }
            this.usersPollingInterval = setTimeout(usersPoll, 5000);
        };

        usersPoll();
    }

    stopPolling() {
        if (this.pollingInterval) {
            clearTimeout(this.pollingInterval);
            this.pollingInterval = null;
        }
    }

    stopUsersPolling() {
        if (this.usersPollingInterval) {
            clearTimeout(this.usersPollingInterval);
            this.usersPollingInterval = null;
        }
    }

    async sendMessage() {
        const message = this.messageInput.value.trim();
        
        if (!message || !this.user) {
            this.showNotification('Please enter a message to send', 'warning');
            return;
        }

        try {
            this.sendButton.disabled = true;
            this.sendButton.innerHTML = '<div class="loading"></div>';

            const response = await fetch('/send_message', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    message: message,
                    room: this.currentRoom
                })
            });

            const data = await response.json();

            if (data.status === 'success') {
                this.messageInput.value = '';
                this.addOwnMessage(message);
                this.showNotification('Message sent successfully! 🎉', 'success');
            } else {
                this.showNotification('Failed to send: ' + data.message, 'error');
            }
        } catch (error) {
            console.error('Error sending message:', error);
            this.showNotification('Network error - check your connection', 'error');
        } finally {
            this.updateSendButtonState();
            this.sendButton.innerHTML = 'Send';
        }
    }

    addOwnMessage(message) {
        const tempMessage = {
            id: 'temp-' + Date.now(),
            user_id: this.user.id,
            username: this.user.display_name,
            message: message,
            timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}),
            is_own: true
        };
        
        this.displayNewMessage(tempMessage, true);
        this.scrollToBottom();
    }

    async loadMessages() {
        try {
            console.log(`📥 Loading messages for room: ${this.currentRoom}, last_id: ${this.lastMessageId}`);
            
            const response = await fetch(`/get_messages?room=${this.currentRoom}&last_id=${this.lastMessageId}`);
            
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            
            const data = await response.json();
            console.log(`📊 Server response - Status: ${data.status}, Messages: ${data.messages ? data.messages.length : 0}`);

            if (data.status === 'success') {
                if (data.messages && data.messages.length > 0) {
                    console.log(`📨 Displaying ${data.messages.length} messages`);
                    this.displayMessages(data.messages);
                    
                    // Update lastMessageId to the highest ID we received
                    const newMessages = data.messages.filter(msg => {
                        const messageIdStr = String(msg.id);
                        return !messageIdStr.startsWith('temp-');
                    });
                    
                    if (newMessages.length > 0) {
                        const maxId = Math.max(...newMessages.map(m => m.id));
                        if (maxId > this.lastMessageId) {
                            this.lastMessageId = maxId;
                            console.log(`🆕 Last message ID updated to: ${this.lastMessageId}`);
                        }
                    }
                } else {
                    console.log('ℹ️ No messages found in this room');
                    if (this.messagesContainer.children.length === 0 || this.messagesContainer.querySelector('.welcome-message')) {
                        this.messagesContainer.innerHTML = `
                            <div class="welcome-message">
                                <h3>No messages yet in ${this.currentRoom}</h3>
                                <p>Be the first to start the conversation! 💬</p>
                            </div>
                        `;
                    }
                }
            } else {
                console.error('❌ Error loading messages:', data.message);
                this.showNotification('Error loading messages: ' + data.message, 'error');
            }
        } catch (error) {
            console.error('❌ Network error loading messages:', error);
            this.showNotification('Network error - trying to reconnect...', 'warning');
        }
    }

    displayMessages(messages) {
        if (!messages || messages.length === 0) {
            console.log('ℹ️ No messages to display');
            return;
        }

        const hasWelcomeMessage = this.messagesContainer.querySelector('.welcome-message');
        const shouldClear = hasWelcomeMessage || this.lastMessageId === 0;
        
        if (shouldClear) {
            this.messagesContainer.innerHTML = '';
            console.log('🧹 Cleared container for new messages');
        }

        let newMessageCount = 0;
        let duplicateMessageCount = 0;
        
        messages.forEach(message => {
            const messageIdStr = String(message.id);
            
            if (messageIdStr.startsWith('temp-')) {
                return;
            }
            
            const existingMessage = this.messagesContainer.querySelector(`[data-message-id="${message.id}"]`);
            if (!existingMessage) {
                const messageElement = this.createMessageElement(message);
                this.messagesContainer.appendChild(messageElement);
                newMessageCount++;
            } else {
                duplicateMessageCount++;
            }
        });

        console.log(`✅ Added ${newMessageCount} new messages, skipped ${duplicateMessageCount} duplicates`);
        
        if (newMessageCount > 0) {
            this.scrollToBottom();
        }
    }

    displayNewMessage(message, isTemp = false) {
        if (!isTemp) {
            const tempMessages = this.messagesContainer.querySelectorAll('[data-message-id^="temp-"]');
            tempMessages.forEach(tempMsg => {
                const tempText = tempMsg.querySelector('.message-text').textContent;
                if (tempText === message.message) {
                    tempMsg.remove();
                }
            });
        }

        const existingMessage = this.messagesContainer.querySelector(`[data-message-id="${message.id}"]`);
        if (!existingMessage) {
            const messageElement = this.createMessageElement(message);
            this.messagesContainer.appendChild(messageElement);
        }
    }

    createMessageElement(message) {
        const messageDiv = document.createElement('div');
        const isOwnMessage = message.is_own;
        
        messageDiv.className = `message ${isOwnMessage ? 'own-message' : 'other-message'}`;
        messageDiv.setAttribute('data-message-id', message.id);
        
        messageDiv.innerHTML = `
            <div class="message-header">
                <span class="message-username">${this.escapeHtml(message.username)}</span>
                <span class="message-time">${message.timestamp}</span>
            </div>
            <div class="message-text">${this.escapeHtml(message.message)}</div>
        `;

        return messageDiv;
    }

    async switchRoom(room) {
        console.log(`🔄 Switching to room: ${room}`);
        this.stopPolling();
        this.currentRoom = room;
        this.lastMessageId = 0;
        this.lastUpdateTime = 0;
        
        // Update UI
        this.currentRoomElement.textContent = this.formatRoomName(room);
        
        // Update active room in sidebar
        document.querySelectorAll('.room-item').forEach(item => {
            item.classList.remove('active');
        });
        document.querySelector(`[data-room="${room}"]`).classList.add('active');
        
        // Show loading state
        this.messagesContainer.innerHTML = `
            <div class="welcome-message">
                <h3>Loading ${this.formatRoomName(room)}...</h3>
                <p>Fetching messages from the server</p>
            </div>
        `;
        
        await this.loadMessages();
        this.startSmartPolling();
        this.toggleSidebar(); // Auto-close on mobile
        this.showNotification(`Switched to ${this.formatRoomName(room)}`, 'info');
    }

    formatRoomName(room) {
        return room.split(' ').map(word => 
            word.charAt(0).toUpperCase() + word.slice(1)
        ).join(' ');
    }

    async createRoom() {
        const roomName = this.newRoomInput.value.trim();
        if (!roomName) {
            this.showNotification('Please enter a room name', 'warning');
            return;
        }

        const roomSlug = roomName.toLowerCase().replace(/\s+/g, '-');
        
        // Check if room already exists
        const existingRoom = document.querySelector(`[data-room="${roomSlug}"]`);
        if (existingRoom) {
            this.showNotification('Room already exists!', 'warning');
            return;
        }

        // Create new room element
        const roomItem = document.createElement('div');
        roomItem.className = 'room-item';
        roomItem.dataset.room = roomSlug;
        roomItem.textContent = `# ${roomName}`;
        
        this.roomsList.appendChild(roomItem);
        this.newRoomInput.value = '';
        
        this.showNotification(`Room "${roomName}" created!`, 'success');
        
        // Switch to the new room
        setTimeout(() => {
            this.switchRoom(roomSlug);
        }, 1000);
    }

    async loadOnlineUsers() {
        try {
            const response = await fetch('/get_online_users');
            const data = await response.json();

            if (data.status === 'success') {
                this.updateOnlineUsersList(data.users, data.count);
            }
        } catch (error) {
            console.error('Error loading online users:', error);
        }
    }

    updateOnlineUsersList(users, count) {
        if (!users || users.length === 0) {
            this.usersList.innerHTML = '<div class="user-item"><span class="user-name">No users online</span></div>';
            this.onlineCountElement.textContent = '0 online';
            return;
        }

        this.usersList.innerHTML = '';
        this.onlineCountElement.textContent = `${count} online`;
        
        users.forEach(user => {
            const userElement = document.createElement('div');
            userElement.className = 'user-item';
            userElement.innerHTML = `
                <span class="user-status"></span>
                <span class="user-name">${this.escapeHtml(user.display_name)}</span>
                ${user.id === this.user?.id ? '<span class="you-badge">(You)</span>' : ''}
            `;
            this.usersList.appendChild(userElement);
        });
    }

    toggleSidebar() {
        const sidebar = document.querySelector('.sidebar');
        const isMobile = window.innerWidth <= 768;
        
        if (isMobile) {
            sidebar.classList.toggle('active');
        } else {
            sidebar.classList.toggle('collapsed');
        }
    }

    async logout() {
        if (confirm('Are you sure you want to logout?')) {
            try {
                this.showNotification('Logging out...', 'info');
                await fetch('/logout', { method: 'POST' });
                window.location.href = '/';
            } catch (error) {
                console.error('Logout error:', error);
                window.location.href = '/';
            }
        }
    }

    showNotification(message, type = 'info') {
        const existingNotification = document.querySelector('.notification');
        if (existingNotification) {
            existingNotification.remove();
        }

        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        notification.textContent = message;
        
        document.body.appendChild(notification);
        
        setTimeout(() => {
            if (notification.parentNode) {
                notification.remove();
            }
        }, 4000);
    }

    updateSendButtonState() {
        const hasMessage = this.messageInput.value.trim().length > 0;
        this.sendButton.disabled = !hasMessage || !this.user;
        
        if (hasMessage && this.user) {
            this.sendButton.style.opacity = '1';
            this.sendButton.style.transform = 'translateY(0)';
        } else {
            this.sendButton.style.opacity = '0.7';
            this.sendButton.style.transform = 'translateY(2px)';
        }
    }

    scrollToBottom() {
        setTimeout(() => {
            this.messagesContainer.scrollTo({
                top: this.messagesContainer.scrollHeight,
                behavior: 'smooth'
            });
        }, 100);
    }

    escapeHtml(unsafe) {
        return unsafe
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }
}

// Initialize when page loads
document.addEventListener('DOMContentLoaded', () => {
    console.log('🚀 School Chat Pro Initializing...');
    new SchoolChat();
    
    // Prevent zoom on double-tap
    document.addEventListener('dblclick', (e) => {
        e.preventDefault();
    }, { passive: false });
    
    // Better touch handling
    document.addEventListener('touchmove', (e) => {
        if (e.scale !== 1) {
            e.preventDefault();
        }
    }, { passive: false });
    
    // Add some interactive effects
    document.addEventListener('mousemove', (e) => {
        const bubbles = document.querySelectorAll('.bubble');
        bubbles.forEach((bubble, index) => {
            const speed = (index + 1) * 0.0002;
            const x = (e.clientX * speed);
            const y = (e.clientY * speed);
            bubble.style.transform = `translate(${x}px, ${y}px)`;
        });
    });
});
