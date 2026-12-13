import numpy as np
from fastapi import FastAPI, HTTPException, Body
from fastapi.middleware.cors import CORSMiddleware
from sklearn.metrics.pairwise import cosine_similarity
from geopy.distance import geodesic
from typing import List, Dict, Any, Optional
from pydantic import BaseModel

app = FastAPI(title="Smart PropTech AI Service", version="2.0.0")

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
def read_root():
    return {"status": "online", "capabilities": ["matchmaking"]}

# --- AI Matchmaking ---

class MatchRequest(BaseModel):
    user1_id: int
    user2_id: int
    user1_vector: List[float] # [smoking, pets, schedule, guests, cleanliness]
    user2_vector: List[float]
    user1_locations: List[Dict[str, float]] # [{"lat": ..., "lng": ...}, ...]
    user2_locations: List[Dict[str, float]]
    weights: Optional[Dict[str, float]] = {"lifestyle": 0.6, "location": 0.4}

@app.post("/matchmaking")
async def matchmaking(request: MatchRequest):
    try:
        # 1. Lifestyle Similarity (Cosine)
        # Reshape for sklearn: (1, n_features)
        v1 = np.array(request.user1_vector).reshape(1, -1)
        v2 = np.array(request.user2_vector).reshape(1, -1)
        
        lifestyle_score = float(cosine_similarity(v1, v2)[0][0])
        
        # 2. Location Proximity (Haversine via geopy)
        # Find minimum distance between any pair of locations
        min_dist_km = float('inf')
        
        # Default to a neutral score if no locations
        location_score = 0.5 
        
        if request.user1_locations and request.user2_locations:
            for loc1 in request.user1_locations:
                for loc2 in request.user2_locations:
                    # geopy expects (lat, lng)
                    p1 = (loc1["lat"], loc1["lng"])
                    p2 = (loc2["lat"], loc2["lng"])
                    dist = geodesic(p1, p2).kilometers
                    if dist < min_dist_km:
                        min_dist_km = dist
            
            # Scoring logic:
            if min_dist_km < 2:
                location_score = 1.0
                loc_comment = "Rất gần nhau (< 2km)"
            elif min_dist_km < 5:
                location_score = 0.8
                loc_comment = "Khá gần (2-5km)"
            elif min_dist_km < 10:
                location_score = 0.6
                loc_comment = "Khoảng cách trung bình (5-10km)"
            elif min_dist_km < 20:
                location_score = 0.4
                loc_comment = "Hơi xa (10-20km)"
            else:
                location_score = 0.2
                loc_comment = "Khá xa (> 20km)"
        else:
             loc_comment = "Chưa có dữ liệu vị trí đầy đủ"

        # 3. Total Score
        w_l = request.weights.get("lifestyle", 0.6)
        w_g = request.weights.get("location", 0.4)
        
        total_score = (w_l * lifestyle_score) + (w_g * location_score)
        
        # Reasoning
        reasoning = []
        if lifestyle_score > 0.8:
            reasoning.append("Lối sống rất hợp nhau.")
        elif lifestyle_score < 0.5:
            reasoning.append("Lối sống có nhiều điểm khác biệt.")
            
        reasoning.append(f"Vị trí: {loc_comment}.")
        
        return {
            "user1_id": request.user1_id,
            "user2_id": request.user2_id,
            "total_score": round(total_score, 2),
            "details": {
                "lifestyle_score": round(lifestyle_score, 2),
                "location_score": round(location_score, 2),
                "min_distance_km": round(min_dist_km, 2) if min_dist_km != float('inf') else None
            },
            "reasoning": " ".join(reasoning)
        }
            
    except Exception as e:
        print(f"[Matchmaking] Error: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


if __name__ == "__main__":
    import uvicorn
    # Make sure to run on 8000 as configured in Node.js
    uvicorn.run(app, host="0.0.0.0", port=8000)
