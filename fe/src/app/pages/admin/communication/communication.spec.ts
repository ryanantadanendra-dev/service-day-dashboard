import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { Communication } from './communication';

describe('Communication', () => {
  let component: Communication;
  let fixture: ComponentFixture<Communication>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Communication],
      providers: [provideHttpClient(), provideRouter([])],
    }).compileComponents();
    fixture = TestBed.createComponent(Communication);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
