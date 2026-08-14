// Mapping of standard SEO categories to YouTube Category IDs
const youtubeCategories = {
    "Film & Animation": 1,
    "Autos & Vehicles": 2,
    "Music": 10,
    "Pets & Animals": 15,
    "Sports": 17,
    "Short Movies": 18,
    "Travel & Events": 19,
    "Gaming": 20,
    "Videoblogging": 21,
    "People & Blogs": 22,
    "Comedy": 23,
    "Entertainment": 24,
    "News & Politics": 25,
    "Howto & Style": 26,
    "Education": 27,
    "Science & Technology": 28,
    "Nonprofits & Activism": 29
};

function getYouTubeCategoryId(categoryName, fallbackId = 24) {
    if (!categoryName) return fallbackId;
    
    // Exact match
    if (youtubeCategories[categoryName]) {
        return youtubeCategories[categoryName];
    }
    
    // Fuzzy match
    const lowerCategory = categoryName.toLowerCase();
    for (const [key, value] of Object.entries(youtubeCategories)) {
        if (key.toLowerCase().includes(lowerCategory) || lowerCategory.includes(key.toLowerCase())) {
            return value;
        }
    }
    
    // Specific hardcoded aliases
    if (lowerCategory.includes("tech") || lowerCategory.includes("science")) return 28;
    if (lowerCategory.includes("travel")) return 19;
    if (lowerCategory.includes("game") || lowerCategory.includes("gaming")) return 20;
    if (lowerCategory.includes("education") || lowerCategory.includes("tutorial")) return 27;
    
    return fallbackId; // Entertainment fallback
}

module.exports = {
    youtubeCategories,
    getYouTubeCategoryId
};
