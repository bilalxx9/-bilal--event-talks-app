// Global State
let allReleases = [];
let filteredReleases = [];
let currentFilter = 'all';
let searchQuery = '';

// DOM Elements
const timelineContainer = document.getElementById('timeline-container');
const loadingState = document.getElementById('loading-state');
const errorState = document.getElementById('error-state');
const emptyState = document.getElementById('empty-state');
const errorMessage = document.getElementById('error-message');
const refreshBtn = document.getElementById('refresh-btn');
const retryBtn = document.getElementById('retry-btn');
const searchInput = document.getElementById('search-input');
const filterBtns = document.querySelectorAll('.filter-btn');

// Stats Elements
const statTotal = document.getElementById('stat-total');
const statFeatures = document.getElementById('stat-features');
const statChanges = document.getElementById('stat-changes');
const statIssues = document.getElementById('stat-issues');

// Modal Elements
const tweetModal = document.getElementById('tweet-modal');
const tweetTextarea = document.getElementById('tweet-textarea');
const charCounter = document.getElementById('char-counter');
const charProgressFill = document.getElementById('char-progress-fill');
const tweetAttachedLink = document.getElementById('tweet-attached-link');
const tweetSubmitBtn = document.getElementById('tweet-submit-btn');
const tweetCancelBtn = document.getElementById('tweet-cancel-btn');
const modalCloseBtn = document.getElementById('modal-close-btn');

let activeTweetLink = '';

// Initialize App
document.addEventListener('DOMContentLoaded', () => {
    fetchReleases(false);
    setupEventListeners();
});

// Event Listeners Setup
function setupEventListeners() {
    // Refresh & Retry
    refreshBtn.addEventListener('click', () => fetchReleases(true));
    retryBtn.addEventListener('click', () => fetchReleases(true));
    
    // Search
    searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value.toLowerCase().trim();
        applyFiltersAndSearch();
    });
    
    // Filters
    filterBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            filterBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentFilter = btn.getAttribute('data-filter');
            applyFiltersAndSearch();
        });
    });

    // Close Modal Events
    modalCloseBtn.addEventListener('click', closeTweetModal);
    tweetCancelBtn.addEventListener('click', closeTweetModal);
    tweetModal.addEventListener('click', (e) => {
        if (e.target === tweetModal) closeTweetModal();
    });

    // Textarea character count
    tweetTextarea.addEventListener('input', updateCharCount);

    // Tweet Submission
    tweetSubmitBtn.addEventListener('click', postTweet);
}

// Fetch Releases from Backend API
async function fetchReleases(forceRefresh = false) {
    showState('loading');
    refreshBtn.classList.add('refreshing');
    refreshBtn.disabled = true;
    
    const url = `/api/releases${forceRefresh ? '?refresh=true' : ''}`;
    
    try {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const payload = await response.json();
        
        if (payload.status === 'success' || payload.status === 'warning') {
            allReleases = payload.data;
            calculateStats();
            applyFiltersAndSearch();
            showState('content');
        } else {
            throw new Error(payload.message || 'Unknown error occurred.');
        }
    } catch (error) {
        console.error("Error fetching release notes:", error);
        errorMessage.textContent = error.message || 'Failed to fetch release notes from Google Cloud feed.';
        showState('error');
    } finally {
        refreshBtn.classList.remove('refreshing');
        refreshBtn.disabled = false;
    }
}

// Calculate Stats for Dashboard (Uses raw/unfiltered dataset)
function calculateStats() {
    let totalItems = 0;
    let featuresCount = 0;
    let changesCount = 0;
    let issuesCount = 0;
    
    allReleases.forEach(entry => {
        entry.items.forEach(item => {
            totalItems++;
            const type = item.type.toLowerCase();
            if (type === 'feature') {
                featuresCount++;
            } else if (type === 'change') {
                changesCount++;
            } else if (type === 'known issue' || type === 'deprecation' || type === 'deprecated') {
                issuesCount++;
            }
        });
    });
    
    statTotal.textContent = totalItems;
    statFeatures.textContent = featuresCount;
    statChanges.textContent = changesCount;
    statIssues.textContent = issuesCount;
}

// Apply Selected Filter and Search Query
function applyFiltersAndSearch() {
    filteredReleases = [];
    
    allReleases.forEach(entry => {
        // Filter items within this entry
        const matchedItems = entry.items.filter(item => {
            // 1. Type Filtering
            let typeMatches = true;
            if (currentFilter !== 'all') {
                const itemType = item.type.toLowerCase();
                if (currentFilter === 'Feature') {
                    typeMatches = (itemType === 'feature');
                } else if (currentFilter === 'Change') {
                    typeMatches = (itemType === 'change');
                } else if (currentFilter === 'Issue-Deprecate') {
                    typeMatches = (itemType === 'known issue' || itemType === 'deprecation' || itemType === 'deprecated');
                }
            }
            
            // 2. Search Text Filtering
            let textMatches = true;
            if (searchQuery) {
                const searchContent = `${item.type} ${item.text_content}`.toLowerCase();
                textMatches = searchContent.includes(searchQuery);
            }
            
            return typeMatches && textMatches;
        });
        
        // If there are matched items for this date, include this entry in rendering
        if (matchedItems.length > 0) {
            filteredReleases.push({
                ...entry,
                items: matchedItems
            });
        }
    });
    
    renderTimeline();
}

// Render Timeline to UI
function renderTimeline() {
    timelineContainer.innerHTML = '';
    
    if (filteredReleases.length === 0) {
        showState('empty');
        return;
    }
    
    showState('content');
    
    filteredReleases.forEach(entry => {
        const dayDiv = document.createElement('div');
        dayDiv.className = 'timeline-day';
        
        // Date Header Column
        const dateHeader = document.createElement('div');
        dateHeader.className = 'timeline-date-header';
        
        // Format date/bubble details
        const formattedDate = entry.date;
        let yearAgoText = '';
        try {
            const entryDate = new Date(entry.updated);
            const today = new Date();
            const diffTime = Math.abs(today - entryDate);
            const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
            
            if (diffDays === 0) {
                yearAgoText = 'Today';
            } else if (diffDays === 1) {
                yearAgoText = 'Yesterday';
            } else {
                yearAgoText = `${diffDays} days ago`;
            }
        } catch (e) {
            yearAgoText = '';
        }
        
        dateHeader.innerHTML = `
            <div class="date-bubble">
                <span class="day">${formattedDate}</span>
                ${yearAgoText ? `<span class="year-ago">${yearAgoText}</span>` : ''}
            </div>
        `;
        dayDiv.appendChild(dateHeader);
        
        // Cards List Column
        const cardsList = document.createElement('div');
        cardsList.className = 'timeline-cards';
        
        entry.items.forEach(item => {
            const card = document.createElement('div');
            const typeClass = item.type.toLowerCase().replace(' ', '-');
            card.className = `release-card type-${typeClass}`;
            
            // Map types to human badges
            let badgeClass = 'badge-general';
            const itemTypeLower = item.type.toLowerCase();
            if (itemTypeLower === 'feature') badgeClass = 'badge-feature';
            else if (itemTypeLower === 'change') badgeClass = 'badge-change';
            else if (itemTypeLower === 'known issue') badgeClass = 'badge-issue';
            else if (itemTypeLower === 'deprecation' || itemTypeLower === 'deprecated') badgeClass = 'badge-deprecate';
            
            card.innerHTML = `
                <div class="card-header">
                    <span class="badge ${badgeClass}">${item.type}</span>
                    <div class="card-actions-wrapper">
                        <button class="card-action-btn btn-share-tweet" title="Tweet about this update" data-id="${item.id}">
                            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"></path></svg>
                        </button>
                    </div>
                </div>
                <div class="card-body">
                    ${item.body}
                </div>
            `;
            
            // Wire up event listener for the tweet button in card
            const tweetBtn = card.querySelector('.btn-share-tweet');
            tweetBtn.addEventListener('click', () => openTweetModal(item, entry.date));
            
            cardsList.appendChild(card);
        });
        
        dayDiv.appendChild(cardsList);
        timelineContainer.appendChild(dayDiv);
    });
}

// Show/Hide States
function showState(state) {
    loadingState.classList.add('hidden');
    errorState.classList.add('hidden');
    emptyState.classList.add('hidden');
    timelineContainer.classList.add('hidden');
    
    if (state === 'loading') {
        loadingState.classList.remove('hidden');
    } else if (state === 'error') {
        errorState.classList.remove('hidden');
    } else if (state === 'empty') {
        emptyState.classList.remove('hidden');
    } else if (state === 'content') {
        timelineContainer.classList.remove('hidden');
    }
}

// Open Tweet Composer Modal
function openTweetModal(item, dateString) {
    // Generate tweet text
    let prefix = '📢';
    const type = item.type.toLowerCase();
    if (type === 'feature') prefix = '🚀 New BigQuery Feature';
    else if (type === 'change') prefix = '🔧 BigQuery Change';
    else if (type === 'known issue') prefix = '⚠️ BigQuery Known Issue';
    else if (type === 'deprecation' || type === 'deprecated') prefix = '🛑 BigQuery Deprecation';
    else prefix = '📢 BigQuery Update';

    // Clean up content text
    let plainContent = item.text_content
        .replace(/\s+/g, ' ') // remove double spaces/newlines
        .trim();
    
    // Truncate text to make room for prefix, link, and hashtags
    // Max tweet len = 280.
    // Prefixes + hashtags + spaces ~ 80-100 chars.
    // Let's limit the content snippet to 140 chars.
    let contentSnippet = plainContent;
    if (plainContent.length > 140) {
        contentSnippet = plainContent.substring(0, 137) + '...';
    }

    const hashtagText = '#BigQuery #GoogleCloud';
    const draftText = `${prefix} (${dateString}):\n\n"${contentSnippet}"\n\n${hashtagText}`;
    
    activeTweetLink = item.link;
    tweetTextarea.value = draftText;
    tweetAttachedLink.textContent = activeTweetLink;
    tweetAttachedLink.href = activeTweetLink;
    
    // Show Modal
    tweetModal.classList.remove('hidden');
    updateCharCount();
    
    // Focus textarea
    setTimeout(() => tweetTextarea.focus(), 100);
}

// Close Tweet Composer Modal
function closeTweetModal() {
    tweetModal.classList.add('hidden');
}

// Update Character Count and Progress Bar
function updateCharCount() {
    const textLen = tweetTextarea.value.length;
    charCounter.textContent = `${textLen} / 280`;
    
    // Color states
    if (textLen > 280) {
        charCounter.style.color = 'var(--color-deprecate)';
        tweetSubmitBtn.disabled = true;
    } else {
        charCounter.style.color = 'var(--text-secondary)';
        tweetSubmitBtn.disabled = false;
    }
    
    // Circular progress filling
    const pct = Math.min(textLen / 280, 1);
    const rotation = pct * 360;
    charProgressFill.style.transform = `rotate(${rotation}deg)`;
    if (textLen > 250) {
        charProgressFill.style.borderColor = textLen > 280 ? 'var(--color-deprecate)' : 'var(--color-issue)';
    } else {
        charProgressFill.style.borderColor = 'var(--color-primary)';
    }
}

// Post Tweet (Opens X/Twitter Intent)
function postTweet() {
    const text = tweetTextarea.value;
    const shareUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(activeTweetLink)}`;
    window.open(shareUrl, '_blank', 'width=550,height=420');
    closeTweetModal();
}
