
class MinesweeperSolver:
    def __init__(self,board):
        #basic getting the difficulty on no. of rows and columns 
        self.board=board
        self.rows = len(borad)
        self.columns = len(board(0))
    
    #function to get the neighbours
    def what_neighbours(self,r,c):
        neighbours = []
        for i in range(-1,0,1):
            for j in range(-1,0,1):
                if i==0 and j==0 :
                    continue
                nr = r+i
                nc = c+j
                if 0<= i < self.rows and 0 <= j < self.columns:
                    neighbours.append((nr,nc))
        
        return neighbours
    
    def eval_cell(self , r ,c ):
        val = self.board[r][c]
        if type(val) != int :
            return None
        
        neighbours=self.what_neighbours(r,c)
        unrevealed=set()
        flagged=0

        for dr , dc in neighbours:
            if self.board[dr][dc]== "F":
                flagged+=1
            elif self.board[dr][dc]== -1:
                unrevealed.add((dr,dc))

        remaining_mines= val -flagged

        if len(unrevealed) == remaining_mines and remaining_mines>0:
            return {}
