from flask import Flask, jsonify, request, render_template
import urllib.request
import ssl
import xml.etree.ElementTree as ET
import re
import time
import os

app = Flask(__name__)

# Simple cache system
cache = {
    "data": None,
    "last_fetched": 0
}
CACHE_DURATION = 600  # 10 minutes cache

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

def clean_html_tags(text):
    """Remove HTML tags for plain text search or description generation."""
    clean = re.compile('<.*?>')
    return re.sub(clean, '', text)

def parse_release_notes():
    context = ssl._create_unverified_context()
    req = urllib.request.Request(FEED_URL, headers={'User-Agent': 'Mozilla/5.0'})
    
    with urllib.request.urlopen(req, context=context) as response:
        xml_data = response.read()
    
    root = ET.fromstring(xml_data)
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    
    entries = root.findall('atom:entry', ns)
    parsed_entries = []
    
    item_counter = 0
    for entry in entries:
        title = entry.find('atom:title', ns).text  # e.g., "June 29, 2026"
        entry_id = entry.find('atom:id', ns).text
        updated = entry.find('atom:updated', ns).text
        link = entry.find('atom:link', ns).attrib.get('href', '')
        
        content_elem = entry.find('atom:content', ns)
        content_text = content_elem.text if content_elem is not None else ''
        
        # Split content by h3 tags to isolate separate update items
        # Format is: <h3>Feature</h3>\n<p>...</p>
        items = re.findall(r'<h3>([^<]+)</h3>([\s\S]*?)(?=<h3>|$)', content_text)
        
        entry_items = []
        
        if not items:
            # Fallback if no <h3> headings found in content
            item_counter += 1
            entry_items.append({
                "id": f"item_{item_counter}",
                "type": "General",
                "body": content_text,
                "text_content": clean_html_tags(content_text).strip(),
                "link": link
            })
        else:
            for heading, body in items:
                item_counter += 1
                heading_clean = heading.strip()
                body_clean = body.strip()
                
                # Make sure links inside body target _blank
                body_clean = body_clean.replace('<a href=', '<a target="_blank" rel="noopener noreferrer" href=')
                
                entry_items.append({
                    "id": f"item_{item_counter}",
                    "type": heading_clean,
                    "body": body_clean,
                    "text_content": clean_html_tags(body_clean).strip(),
                    # Deep link to specific date section
                    "link": link
                })
        
        parsed_entries.append({
            "date": title,
            "id": entry_id,
            "updated": updated,
            "link": link,
            "items": entry_items
        })
        
    return parsed_entries

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    current_time = time.time()
    
    if force_refresh or cache["data"] is None or (current_time - cache["last_fetched"]) > CACHE_DURATION:
        try:
            cache["data"] = parse_release_notes()
            cache["last_fetched"] = current_time
            return jsonify({
                "status": "success",
                "source": "live",
                "timestamp": current_time,
                "data": cache["data"]
            })
        except Exception as e:
            # Return cached data if error occurs during live fetch, if available
            if cache["data"] is not None:
                return jsonify({
                    "status": "warning",
                    "message": f"Failed to fetch live data ({str(e)}). Returning cached version.",
                    "source": "cache",
                    "timestamp": cache["last_fetched"],
                    "data": cache["data"]
                })
            return jsonify({
                "status": "error",
                "message": str(e)
            }), 500
    
    return jsonify({
        "status": "success",
        "source": "cache",
        "timestamp": cache["last_fetched"],
        "data": cache["data"]
    })

if __name__ == '__main__':
    app.run(debug=True, port=5000)
