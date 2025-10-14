// Mock data for development when MongoDB is not available
export const mockDogs = [
  {
    _id: '1',
    name: 'Buddy',
    age: 3,
    gender: 'male',
    identificationMark: 'White patch on left ear',
    photos: ['https://images.unsplash.com/photo-1552053831-71594a27632d?w=400'],
    pickupLocality: 'Downtown District',
    reporter: {
      name: 'Alex Johnson',
      contact: '+1234567890',
      address: '123 Main St, City Center'
    },
    admissionDate: new Date('2024-01-15'),
    vaccination: {
      known: true,
      rabies: true,
      nineInOne: false
    },
    health: {
      ears: 'Clean, no discharge',
      noseThroat: 'Normal breathing',
      mouthTeeth: 'Some tartar buildup',
      genitals: 'Normal',
      bodyCoat: 'Thick, healthy coat'
    },
    generalCondition: ['CKD'],
    remarks: 'Requires regular monitoring and medication',
    bloodTest: {
      required: true,
      tests: ['CBC', 'KFT'],
      lastReportDate: new Date('2024-01-20'),
      reports: ['https://images.unsplash.com/photo-1559757148-5c350d0d3c56?w=400']
    },
    lastFeedingTime: new Date('2024-01-21T08:00:00'),
    surgeryTime: new Date('2024-01-22T10:00:00'),
    prescription: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=400',
    releaseDate: null,
    severity: 'High',
    lastDripTime: new Date('2024-01-21T14:00:00'),
    status: 'active',
    remarksPending: true,
    abcCase: false,
    createdAt: new Date('2024-01-15T09:30:00'),
    updatedAt: new Date('2024-01-21T14:00:00')
  },
  {
    _id: '2',
    name: 'Molly',
    age: 2,
    gender: 'female',
    identificationMark: 'Brown spot on back',
    photos: ['https://images.unsplash.com/photo-1548199973-03cce0bbc87b?w=400'],
    pickupLocality: 'East Side',
    reporter: {
      name: 'Priya Patel',
      contact: '+19998887777',
      address: '456 Oak Ave, East Side'
    },
    admissionDate: new Date('2024-01-18'),
    vaccination: {
      known: false
    },
    health: {
      ears: 'Minor infection',
      noseThroat: 'Slight congestion',
      mouthTeeth: 'Good condition',
      genitals: 'Normal',
      bodyCoat: 'Thin coat, needs nutrition'
    },
    generalCondition: ['Pneumonia'],
    remarks: 'Responding well to treatment',
    bloodTest: {
      required: false,
      tests: [],
      lastReportDate: null,
      reports: []
    },
    lastFeedingTime: new Date('2024-01-21T07:30:00'),
    surgeryTime: null,
    prescription: null,
    releaseDate: null,
    severity: 'Moderate',
    lastDripTime: null,
    status: 'active',
    remarksPending: true,
    abcCase: false,
    createdAt: new Date('2024-01-18T11:15:00'),
    updatedAt: new Date('2024-01-21T07:30:00')
  },
  {
    _id: '3',
    name: 'Rocky',
    age: 5,
    gender: 'male',
    identificationMark: 'Missing tip of tail',
    photos: ['https://images.unsplash.com/photo-1583337130417-3346a1be7dee?w=400'],
    pickupLocality: 'West End',
    reporter: {
      name: 'Sam Wilson'
    },
    admissionDate: new Date('2024-01-20'),
    vaccination: {
      known: true,
      rabies: true,
      nineInOne: true
    },
    health: {
      ears: 'Clean',
      noseThroat: 'Normal',
      mouthTeeth: 'Excellent condition',
      genitals: 'Normal',
      bodyCoat: 'Shiny, healthy coat'
    },
    generalCondition: ['Bite Wound'],
    remarks: 'Healing well, friendly disposition',
    bloodTest: {
      required: true,
      tests: ['CBC'],
      lastReportDate: new Date('2024-01-21'),
      reports: ['https://images.unsplash.com/photo-1576091160399-112ba8d25d1f?w=400']
    },
    lastFeedingTime: new Date('2024-01-21T09:00:00'),
    surgeryTime: new Date('2024-01-21T15:30:00'),
    prescription: 'https://images.unsplash.com/photo-1607619056574-7b8d3ee536b2?w=400',
    releaseDate: null,
    severity: 'Low',
    lastDripTime: null,
    status: 'active',
    remarksPending: false,
    abcCase: false,
    createdAt: new Date('2024-01-20T14:45:00'),
    updatedAt: new Date('2024-01-21T15:30:00')
  },
  {
    _id: '4',
    name: 'Luna',
    age: 1,
    gender: 'female',
    identificationMark: 'Blue collar',
    photos: ['https://images.unsplash.com/photo-1551717743-49959800b1f6?w=400'],
    pickupLocality: 'North Park',
    reporter: {
      name: 'Maria Garcia',
      contact: '+15556667777',
      address: '789 Pine St, North Park'
    },
    admissionDate: new Date('2024-01-19'),
    vaccination: {
      known: true,
      rabies: false,
      nineInOne: true
    },
    health: {
      ears: 'Normal',
      noseThroat: 'Normal',
      mouthTeeth: 'Good for age',
      genitals: 'Normal',
      bodyCoat: 'Soft, puppy coat'
    },
    generalCondition: ['Distemper'],
    remarks: 'Young puppy, needs intensive care',
    bloodTest: {
      required: true,
      tests: ['PCR', 'Distemper'],
      lastReportDate: new Date('2024-01-20'),
      reports: ['https://images.unsplash.com/photo-1576091160550-2173dba999ef?w=400']
    },
    lastFeedingTime: new Date('2024-01-21T06:00:00'),
    surgeryTime: null,
    prescription: null,
    releaseDate: null,
    severity: 'High',
    lastDripTime: new Date('2024-01-21T12:00:00'),
    status: 'active',
    remarksPending: false,
    abcCase: false,
    createdAt: new Date('2024-01-19T16:20:00'),
    updatedAt: new Date('2024-01-21T12:00:00')
  },
  {
    _id: '5',
    name: 'Max',
    age: 4,
    gender: 'male',
    identificationMark: 'Black and white markings',
    photos: ['https://images.unsplash.com/photo-1583337130417-3346a1be7dee?w=400'],
    pickupLocality: 'Southside',
    reporter: {
      name: 'David Lee',
      contact: '+14443332222'
    },
    admissionDate: new Date('2024-01-16'),
    vaccination: {
      known: false
    },
    health: {
      ears: 'Clean',
      noseThroat: 'Normal',
      mouthTeeth: 'Some wear',
      genitals: 'Normal',
      bodyCoat: 'Thick, needs grooming'
    },
    generalCondition: ['Heart Problem'],
    remarks: 'Stable condition, monitoring heart rate',
    bloodTest: {
      required: true,
      tests: ['CBC', 'LFT'],
      lastReportDate: new Date('2024-01-18'),
      reports: ['https://images.unsplash.com/photo-1559757148-5c350d0d3c56?w=400']
    },
    lastFeedingTime: new Date('2024-01-21T08:30:00'),
    surgeryTime: new Date('2024-01-23T09:00:00'),
    prescription: 'https://images.unsplash.com/photo-1607619056574-7b8d3ee536b2?w=400',
    releaseDate: new Date('2024-01-25'),
    severity: 'Moderate',
    lastDripTime: null,
    status: 'released',
    remarksPending: false,
    abcCase: false,
    createdAt: new Date('2024-01-16T10:30:00'),
    updatedAt: new Date('2024-01-21T08:30:00')
  },
  {
    _id: '6',
    name: 'Bella',
    age: 6,
    gender: 'female',
    identificationMark: 'Golden retriever mix',
    photos: ['https://images.unsplash.com/photo-1552053831-71594a27632d?w=400'],
    pickupLocality: 'Central Plaza',
    reporter: {
      name: 'Jennifer Brown',
      contact: '+17778889999',
      address: '321 Elm St, Central Plaza'
    },
    admissionDate: new Date('2024-01-14'),
    vaccination: {
      known: true,
      rabies: true,
      nineInOne: true
    },
    health: {
      ears: 'Clean',
      noseThroat: 'Normal',
      mouthTeeth: 'Good condition',
      genitals: 'Normal',
      bodyCoat: 'Beautiful golden coat'
    },
    generalCondition: ['Hip Dysplasia'],
    remarks: 'Senior dog, gentle and calm',
    bloodTest: {
      required: true,
      tests: ['CBC', 'KFT'],
      lastReportDate: new Date('2024-01-16'),
      reports: ['https://images.unsplash.com/photo-1576091160399-112ba8d25d1f?w=400']
    },
    lastFeedingTime: new Date('2024-01-21T07:00:00'),
    surgeryTime: new Date('2024-01-17T11:00:00'),
    prescription: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=400',
    releaseDate: new Date('2024-01-20'),
    severity: 'Low',
    lastDripTime: null,
    status: 'released',
    remarksPending: false,
    abcCase: false,
    createdAt: new Date('2024-01-14T13:45:00'),
    updatedAt: new Date('2024-01-21T07:00:00')
  }
]

export const mockStats = {
  total: mockDogs.length,
  severe: mockDogs.filter(d => d.severity === 'High' && d.status !== 'deceased').length,
  recovered: mockDogs.filter(d => d.status === 'released').length,
  pendingRemarks: mockDogs.filter(d => d.remarksPending && d.status === 'active').length,
  abcSuccess: mockDogs.filter(d => d.abcCase && d.status === 'released').length
}

// Simulate API delay
export const simulateDelay = (ms: number = 500) => new Promise(resolve => setTimeout(resolve, ms))

// Mock API functions
export const mockApi = {
  async getDogs(params: { condition?: string; severity?: string; vaccination?: string; status?: string; reporter?: string; q?: string; sort?: string; page?: number; limit?: number }) {
    await simulateDelay(300)
    
    let filteredDogs = [...mockDogs]
    
    // Apply filters
    if (params.condition) {
      filteredDogs = filteredDogs.filter(d => d.generalCondition.includes(params.condition!))
    }
    if (params.severity) {
      filteredDogs = filteredDogs.filter(d => d.severity === params.severity)
    }
    if (params.vaccination === 'known') {
      filteredDogs = filteredDogs.filter(d => d.vaccination.known === true)
    }
    if (params.vaccination === 'unknown') {
      filteredDogs = filteredDogs.filter(d => d.vaccination.known === false)
    }
    if (params.status) {
      filteredDogs = filteredDogs.filter(d => d.status === params.status)
    }
    if (params.reporter) {
      filteredDogs = filteredDogs.filter(d => 
        d.reporter?.name?.toLowerCase().includes(params.reporter!.toLowerCase())
      )
    }
    if (params.q) {
      const query = params.q.toLowerCase()
      filteredDogs = filteredDogs.filter(d => 
        d.name.toLowerCase().includes(query) || 
        d.pickupLocality.toLowerCase().includes(query)
      )
    }
    
    // Apply sorting
    if (params.sort) {
      const [field, direction] = params.sort.split(':')
      const dir = direction === 'desc' ? -1 : 1
      filteredDogs.sort((a, b) => {
        const aVal = (a as any)[field]
        const bVal = (b as any)[field]
        if (aVal == null && bVal == null) return 0
        if (aVal == null) return 1 * dir
        if (bVal == null) return -1 * dir
        if (aVal < bVal) return -1 * dir
        if (aVal > bVal) return 1 * dir
        return 0
      })
    }
    
    // Apply pagination
    const page = parseInt(String(params.page)) || 1
    const limit = parseInt(String(params.limit)) || 12
    const skip = (page - 1) * limit
    
    const items = filteredDogs.slice(skip, skip + limit)
    const total = filteredDogs.length
    const pages = Math.ceil(total / limit)
    
    return { items, total, page, pages }
  },
  
  async getDog(id: string) {
    await simulateDelay(200)
    return mockDogs.find(d => d._id === id) || null
  },
  
  async getStats() {
    await simulateDelay(100)
    return mockStats
  },
  
  async createDog(data: any) {
    await simulateDelay(500)
    const newDog = {
      ...data,
      _id: String(mockDogs.length + 1),
      createdAt: new Date(),
      updatedAt: new Date()
    }
    mockDogs.push(newDog)
    return newDog
  },
  
  async updateDog(id: string, data: any) {
    await simulateDelay(300)
    const index = mockDogs.findIndex(d => d._id === id)
    if (index === -1) return null
    
    // Business rule: Only active dogs can have pending remarks
    // Clear pending remarks flag when dog is released or deceased
    if (data.status === 'released' || data.status === 'deceased') {
      data.remarksPending = false
    }
    
    mockDogs[index] = { ...mockDogs[index], ...data, updatedAt: new Date() }
    return mockDogs[index]
  },
  
  async deleteDog(id: string) {
    await simulateDelay(200)
    const index = mockDogs.findIndex(d => d._id === id)
    if (index === -1) return false
    
    mockDogs.splice(index, 1)
    return true
  }
}


