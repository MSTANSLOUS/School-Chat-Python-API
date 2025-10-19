class AuthManager {
    constructor() {
        this.initializeElements();
        this.setupEventListeners();
    }

    initializeElements() {
        this.loginForm = document.getElementById('loginForm');
        this.registerForm = document.getElementById('registerForm');
        this.authMessage = document.getElementById('authMessage');
    }

    setupEventListeners() {
        this.loginForm.addEventListener('submit', (e) => this.handleLogin(e));
        this.registerForm.addEventListener('submit', (e) => this.handleRegister(e));
    }

    async handleLogin(e) {
        e.preventDefault();
        
        const formData = new FormData(this.loginForm);
        const data = {
            username: formData.get('username'),
            password: formData.get('password')
        };

        await this.submitAuth('/login', data, 'Signing in...');
    }

    async handleRegister(e) {
        e.preventDefault();
        
        const formData = new FormData(this.registerForm);
        const data = {
            username: formData.get('username'),
            password: formData.get('password'),
            display_name: formData.get('display_name')
        };

        console.log('Registration data:', data); // Debug log
        await this.submitAuth('/register', data, 'Creating account...');
    }

    async submitAuth(url, data, loadingText) {
        const submitBtn = event.submitter;
        const originalText = submitBtn.innerHTML;
        
        try {
            submitBtn.disabled = true;
            submitBtn.innerHTML = `<div class="loading"></div> ${loadingText}`;
            
            console.log('Sending request to:', url, data); // Debug log
            
            const response = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(data)
            });

            const result = await response.json();
            console.log('Server response:', result); // Debug log

            if (result.status === 'success') {
                this.showMessage('Success! Redirecting...', 'success');
                setTimeout(() => {
                    window.location.href = '/';
                }, 1000);
            } else {
                this.showMessage(result.message, 'error');
            }
        } catch (error) {
            console.error('Auth error:', error);
            this.showMessage('Network error. Please try again.', 'error');
        } finally {
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalText;
        }
    }

    showMessage(message, type) {
        this.authMessage.textContent = message;
        this.authMessage.className = `auth-message auth-message-${type}`;
        this.authMessage.style.display = 'block';
        
        // Keep the message visible longer for errors
        const duration = type === 'error' ? 8000 : 5000;
        setTimeout(() => {
            this.authMessage.style.display = 'none';
        }, duration);
    }
}

// Initialize auth manager when page loads
document.addEventListener('DOMContentLoaded', () => {
    new AuthManager();
});
