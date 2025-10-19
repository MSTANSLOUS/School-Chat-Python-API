class SchoolChat {
    constructor() {
        this.currentRoom = 'general';
        this.username = '';
        this.lastMessageId = 0;
        this.lastUpdateTime = 0;
        this.isConnected = false;
        this.pollingInterval = null;
        this.eventSource = null;
        this.retryCount = 0;
        this.maxRetries = 5;
        
        this.initializeElements();
        this.setupEventListeners();
        this.loadRooms();
        this.startSmartPolling();
        // this.startSSE(); // Uncomment for Server-Sent Events (more advanced)
    }

    initializeElements() {
        this.messagesContainer = document.getElementById('messagesContainer');
        this.messageInput = document.getElementById('messageInput');
        this.sendButton = document.getElementById('sendButton');
        this.usernameInput = document.getElementById('usernameInput');
        this.roomSelect = document.getElementById('roomSelect');
        this.roomsList = document.getElementById('roomsList');
        this.connectionStatus = document.getElementById('connectionStatus');
    }

    setupEventListeners() {
        this.sendButton.addEventListener('click', () => this.sendMessage());
        this.messageInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.sendMessage();
            }
        });

        this.roomSelect.addEventListener('change', (e) => {
            this.switchRoom(e.target.value);
        });

        this.usernameInput.addEventListener('input', (e) => {
            this.username = e.target.value.trim();
            this.updateSendButtonState();
            this.saveUserData();
        });

        this.messageInput.addEventListener('input', () => {
            this.updateSendButtonState();
        });

        // Load saved username
        this.loadUserData();

        // Handle visibility change (tab switching)
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) {
                this.loadMessages(); // Refresh when coming back to tab
            }
        });

        // Handle online/offline events
        window.addEventListener('online', () => {
            this.showNotification('Connection restored', 'success');
            this.startSmartPolling();
        });

        window.addEventListener('offline', () => {
            this.showNotification('Connection lost', 'error');
            this.stopPolling();
        });
    }

    startSmartPolling() {
        this.stopPolling(); // Clear any existing interval
        
        const smartPoll = async () => {
            if (document.hidden) {
                // Tab is hidden, poll less frequently
                setTimeout(smartPoll, 5000);
                return;
            }

            try {
                // First check if there are updates (lightweight request)
                const updateCheck = await fetch(`/check_updates?room=${this.currentRoom}&last_update=${this.lastUpdateTime}`);
                const updateData = await updateCheck.json();

                if (updateData.status === 'success' && updateData.has_updates) {
                    // There are updates, load new messages
                    await this.loadMessages();
                    this.lastUpdateTime = updateData.last_update;
                }
                
                // Success - use normal polling speed
                this.retryCount = 0;
                this.pollingInterval = setTimeout(smartPoll, 1000); // Check every second
                
            } catch (error) {
                console.error('Polling error:', error);
                this.retryCount++;
                
                // Exponential backoff on errors
                const backoffDelay = Math.min(1000 * Math.pow(2, this.retryCount), 30000);
                this.pollingInterval = setTimeout(smartPoll, backoffDelay);
                
                if (this.retryCount >= this.maxRetries) {
                    this.showNotification('Connection issues. Please refresh.', 'error');
                }
            }
        };

        // Initial poll
        smartPoll();
    }

    // Advanced: Server-Sent Events (True real-time)
    startSSE() {
        if (this.eventSource) {
            this.eventSource.close();
        }

        try {
            this.eventSource = new EventSource(`/stream?room=${this.currentRoom}`);
            
            this.eventSource.onmessage = (event) => {
                const message = JSON.parse(event.data);
                this.displayNewMessage(message);
                this.lastMessageId = Math.max(this.lastMessageId, message.id);
                this.scrollToBottom();
            };

            this.eventSource.onerror = (error) => {
                console.error('SSE error:', error);
                this.eventSource.close();
                // Fall back to smart polling
                setTimeout(() => this.startSmartPolling(), 5000);
            };

            this.eventSource.onopen = () => {
                console.log('SSE connection opened');
                this.showNotification('Live connection established', 'success');
            };

        } catch (error) {
            console.log('SSE not supported, falling back to polling');
            this.startSmartPolling();
        }
    }

    stopPolling() {
        if (this.pollingInterval) {
            clearTimeout(this.pollingInterval);
            this.pollingInterval = null;
        }
        if (this.eventSource) {
            this.eventSource.close();
            this.eventSource = null;
        }
    }

    async sendMessage() {
        const message = this.messageInput.value.trim();
        
        if (!message || !this.username) {
            this.showNotification('Please enter your name and a message', 'warning');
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
                    username: this.username,
                    message: message,
                    room: this.currentRoom
                })
            });

            const data = await response.json();

            if (data.status === 'success') {
                this.messageInput.value = '';
                // Immediately add the message to the chat for instant feedback
                this.addOwnMessage(message);
                // Then sync with server
                setTimeout(() => this.loadMessages(), 100);
            } else {
                this.showNotification('Error: ' + data.message, 'error');
            }
        } catch (error) {
            console.error('Error sending message:', error);
            this.showNotification('Failed to send message. Please check your connection.', 'error');
        } finally {
            this.updateSendButtonState();
            this.sendButton.innerHTML = '<span>Send</span>';
        }
    }

    addOwnMessage(message) {
        const tempMessage = {
            id: 'temp-' + Date.now(),
            username: this.username,
            message: message,
            timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}),
            date: new Date().toLocaleDateString()
        };
        
        this.displayNewMessage(tempMessage, true);
        this.scrollToBottom();
    }

    async loadMessages() {
        try {
            const response = await fetch(`/get_messages?room=${this.currentRoom}&last_id=${this.lastMessageId}`);
            const data = await response.json();

            if (data.status === 'success') {
                if (data.messages.length > 0) {
                    this.displayMessages(data.messages);
                    this.lastMessageId = Math.max(...data.messages.map(m => m.id));
                    this.lastUpdateTime = data.last_update;
                }
            }
        } catch (error) {
            console.error('Error loading messages:', error);
        }
    }

    displayMessages(messages) {
        if (messages.length === 0) return;

        // If no messages exist yet, clear the welcome message
        if (this.messagesContainer.querySelector('.welcome-message')) {
            this.messagesContainer.innerHTML = '';
        }

        messages.forEach(message => {
            // Check if message already exists (for duplicates)
            const existingMessage = this.messagesContainer.querySelector(`[data-message-id="${message.id}"]`);
            if (!existingMessage && !message.id.startsWith('temp-')) {
                const messageElement = this.createMessageElement(message);
                this.messagesContainer.appendChild(messageElement);
            }
        });

        this.scrollToBottom();
    }

    displayNewMessage(message, isTemp = false) {
        // Remove any temporary messages with the same content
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
            
            // Add subtle animation for new messages
            messageElement.style.animation = 'messageAppear 0.3s ease-out';
        }
    }

    createMessageElement(message) {
        const messageDiv = document.createElement('div');
        const isOwnMessage = message.username === this.username;
        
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
        this.stopPolling();
        this.currentRoom = room;
        this.lastMessageId = 0;
        this.lastUpdateTime = 0;
        
        this.messagesContainer.innerHTML = '<div class="welcome-message"><h3>Loading messages...</h3></div>';
        
        await this.loadMessages();
        this.loadRooms();
        this.startSmartPolling();
        this.saveUserData();
    }

    showNotification(message, type = 'info') {
        // Remove existing notifications
        const existingNotification = document.querySelector('.notification');
        if (existingNotification) {
            existingNotification.remove();
        }

        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        notification.textContent = message;
        
        document.body.appendChild(notification);
        
        // Auto-remove after 3 seconds
        setTimeout(() => {
            if (notification.parentNode) {
                notification.remove();
            }
        }, 3000);
    }

    saveUserData() {
        const userData = {
            username: this.username,
            lastRoom: this.currentRoom
        };
        localStorage.setItem('schoolChatData', JSON.stringify(userData));
    }

    loadUserData() {
        try {
            const saved = localStorage.getItem('schoolChatData');
            if (saved) {
                const userData = JSON.parse(saved);
                this.username = userData.username || '';
                this.usernameInput.value = this.username;
                
                if (userData.lastRoom && userData.lastRoom !== this.currentRoom) {
                    this.switchRoom(userData.lastRoom);
                }
            }
        } catch (e) {
            console.log('No saved user data found');
        }
    }

    scrollToBottom() {
        this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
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

// Initialize the chat when the page loads
document.addEventListener('DOMContentLoaded', () => {
    new SchoolChat();
});
